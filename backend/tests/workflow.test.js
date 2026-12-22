import '../src/config.js';
import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

import { app } from '../src/server.js';
import {
  User,
  DonorProfile,
  HospitalProfile,
  BloodRequest,
  Donation,
  Notification
} from '../src/models/mongooseModels.js';
import { runInTransaction } from '../src/utils/transaction.js';

let server;
let baseUrl;

function buildTestDbUri(sourceUri) {
  const url = new URL(sourceUri);
  url.pathname = '/bloodlink_test_suite';
  return url.toString();
}

async function apiRequest(path, { method = 'GET', token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

before(async () => {
  const testDbUri = buildTestDbUri(process.env.DATABASE_URL || 'mongodb://127.0.0.1:27017/bloodlink');
  await mongoose.connect(testDbUri);

  // Ensure indexes (2dsphere and Donation unique compound index) exist in test DB
  await Promise.all([
    User.syncIndexes(),
    DonorProfile.syncIndexes(),
    HospitalProfile.syncIndexes(),
    BloodRequest.syncIndexes(),
    Donation.syncIndexes(),
    Notification.syncIndexes()
  ]);

  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    DonorProfile.deleteMany({}),
    HospitalProfile.deleteMany({}),
    BloodRequest.deleteMany({}),
    Donation.deleteMany({}),
    Notification.deleteMany({})
  ]);
});

async function createAdminAndLogin() {
  const passwordHash = await bcrypt.hash('admin1234', 10);
  await User.create({
    email: 'root@bloodlink.test',
    password: passwordHash,
    role: 'ADMIN'
  });
  const loginRes = await apiRequest('/api/auth/login', {
    method: 'POST',
    body: { email: 'root@bloodlink.test', password: 'admin1234' }
  });
  return loginRes.data.token;
}

async function registerHospital(email, name, licenseNumber, coords = [86.2012, 22.7673]) {
  return apiRequest('/api/auth/register', {
    method: 'POST',
    body: {
      email,
      password: 'password123',
      role: 'HOSPITAL',
      name,
      phone: '9998887776',
      address: '100 Medical Ave',
      latitude: coords[1],
      longitude: coords[0],
      additionalDetails: { licenseNumber }
    }
  });
}

async function registerDonor(email, name, bloodGroup, coords = [86.2050, 22.7700]) {
  return apiRequest('/api/auth/register', {
    method: 'POST',
    body: {
      email,
      password: 'password123',
      role: 'DONOR',
      name,
      phone: '9876543210',
      address: '10 Donor St',
      latitude: coords[1],
      longitude: coords[0],
      additionalDetails: {
        bloodGroup,
        age: 26,
        gender: 'Male',
        weight: 70
      }
    }
  });
}

test('Auth & RBAC: prevents public admin signup, supports donor/hospital registration, login, and token expiry check', async () => {
  // Attempt unauthorized ADMIN registration
  const adminSignup = await apiRequest('/api/auth/register', {
    method: 'POST',
    body: {
      email: 'attacker-admin@test.com',
      password: 'password123',
      role: 'ADMIN',
      name: 'Fake Admin',
      latitude: 22.7,
      longitude: 86.2
    }
  });
  assert.equal(adminSignup.status, 403);

  // Invalid coordinates rejected cleanly (no silent default)
  const badCoordReg = await apiRequest('/api/auth/register', {
    method: 'POST',
    body: {
      email: 'bad@test.com',
      password: 'password123',
      role: 'DONOR',
      name: 'Bad Coords',
      latitude: 95,
      longitude: 200,
      additionalDetails: { bloodGroup: 'O+', age: 25, weight: 70 }
    }
  });
  assert.equal(badCoordReg.status, 400);

  // Valid donor & hospital registration
  const donorReg = await registerDonor('donor1@test.com', 'Donor One', 'O+');
  assert.equal(donorReg.status, 201);
  assert.ok(donorReg.data.token);
  assert.equal(donorReg.data.user.role, 'DONOR');
  assert.equal(donorReg.data.user.password, undefined);

  const hospReg = await registerHospital('hosp1@test.com', 'City Hospital', 'LIC-1001');
  assert.equal(hospReg.status, 201);
  assert.equal(hospReg.data.user.profile.isVerified, false);

  // Login works and /auth/me returns sanitized profile
  const loginRes = await apiRequest('/api/auth/login', {
    method: 'POST',
    body: { email: 'donor1@test.com', password: 'password123' }
  });
  assert.equal(loginRes.status, 200);
  const meRes = await apiRequest('/api/auth/me', { token: loginRes.data.token });
  assert.equal(meRes.status, 200);
  assert.equal(meRes.data.user.email, 'donor1@test.com');

  // Expired JWT returns 401
  const expiredToken = jwt.sign(
    { id: donorReg.data.user.id, email: 'donor1@test.com', role: 'DONOR' },
    process.env.JWT_SECRET,
    { expiresIn: '-10s' }
  );
  const expiredRes = await apiRequest('/api/auth/me', { token: expiredToken });
  assert.equal(expiredRes.status, 401);
});

test('Hospital verification & re-verification revocation on license change', async () => {
  const adminToken = await createAdminAndLogin();
  const hospReg = await registerHospital('hosp@test.com', 'Metro Care', 'LIC-2001');
  const hospToken = hospReg.data.token;
  const hospId = hospReg.data.user.id;

  // Unverified hospital cannot create blood request
  const futureDeadline = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const blockedReq = await apiRequest('/api/requests', {
    method: 'POST',
    token: hospToken,
    body: { bloodGroup: 'O+', description: 'Urgent', requiredBefore: futureDeadline, radius: 10 }
  });
  assert.equal(blockedReq.status, 403);

  // Admin verifies hospital (and verify password hash is not leaked in admin list)
  const hospitalsList = await apiRequest('/api/admin/hospitals', { token: adminToken });
  assert.equal(hospitalsList.status, 200);
  assert.equal(hospitalsList.data[0].password, undefined);

  const verifyRes = await apiRequest(`/api/admin/hospitals/${hospId}/verify`, {
    method: 'PUT',
    token: adminToken,
    body: { verify: true }
  });
  assert.equal(verifyRes.status, 200);
  assert.equal(verifyRes.data.isVerified, true);

  // Changing license number automatically revokes verification
  const updateRes = await apiRequest('/api/hospitals/profile', {
    method: 'PUT',
    token: hospToken,
    body: { licenseNumber: 'LIC-9999-CHANGED' }
  });
  assert.equal(updateRes.status, 200);
  assert.equal(updateRes.data.verificationRevoked, true);
  assert.equal(updateRes.data.profile.isVerified, false);
});

test('Haversine distance matching, bulk notifications, duplicate prevention, single donor selection, completion & certificate', async () => {
  const adminToken = await createAdminAndLogin();
  const hosp1 = await registerHospital('h1@test.com', 'Central Blood Bank', 'LIC-3001', [86.2012, 22.7673]);
  const hosp2 = await registerHospital('h2@test.com', 'Other Hospital', 'LIC-3002', [86.2012, 22.7673]);

  await apiRequest(`/api/admin/hospitals/${hosp1.data.user.id}/verify`, {
    method: 'PUT',
    token: adminToken,
    body: { verify: true }
  });
  await apiRequest(`/api/admin/hospitals/${hosp2.data.user.id}/verify`, {
    method: 'PUT',
    token: adminToken,
    body: { verify: true }
  });

  // Nearby eligible O+ donors (~0.5 km away)
  const d1 = await registerDonor('d1@test.com', 'Donor Near 1', 'O+', [86.2050, 22.7700]);
  const d2 = await registerDonor('d2@test.com', 'Donor Near 2', 'O+', [86.2060, 22.7710]);
  // Far O+ donor (~150 km away)
  const dFar = await registerDonor('dfar@test.com', 'Donor Far', 'O+', [85.0000, 23.5000]);
  // Nearby wrong blood group
  const dWrongBg = await registerDonor('dwrong@test.com', 'Donor A+', 'A+', [86.2050, 22.7700]);

  const deadline = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
  const createRes = await apiRequest('/api/requests', {
    method: 'POST',
    token: hosp1.data.token,
    body: {
      bloodGroup: 'O+',
      description: 'Surgery donor needed at Blood Bank Gate 2',
      requiredBefore: deadline,
      radius: 10
    }
  });
  assert.equal(createRes.status, 201);
  assert.equal(createRes.data.matchedDonorsCount, 2);
  const requestId = createRes.data.request.id;

  // Verify bulk notifications reached d1 & d2, NOT dFar or dWrongBg
  const n1 = await apiRequest('/api/users/notifications', { token: d1.data.token });
  const n2 = await apiRequest('/api/users/notifications', { token: d2.data.token });
  const nFar = await apiRequest('/api/users/notifications', { token: dFar.data.token });
  const nWrong = await apiRequest('/api/users/notifications', { token: dWrongBg.data.token });
  assert.equal(n1.data.length, 1);
  assert.equal(n2.data.length, 1);
  assert.equal(nFar.data.length, 0);
  assert.equal(nWrong.data.length, 0);

  // Notification ownership check: d2 cannot mark d1's notification as read
  const badNotifRead = await apiRequest(`/api/users/notifications/${n1.data[0].id}/read`, {
    method: 'PUT',
    token: d2.data.token
  });
  assert.equal(badNotifRead.status, 404);

  // Multiple donors apply; concurrent duplicate application by d1 is rejected
  const [app1a, app1b] = await Promise.all([
    apiRequest('/api/donations/apply', { method: 'POST', token: d1.data.token, body: { requestId } }),
    apiRequest('/api/donations/apply', { method: 'POST', token: d1.data.token, body: { requestId } })
  ]);
  const app1Statuses = [app1a.status, app1b.status].sort();
  assert.deepEqual(app1Statuses, [201, 409]);

  const app2 = await apiRequest('/api/donations/apply', {
    method: 'POST',
    token: d2.data.token,
    body: { requestId }
  });
  assert.equal(app2.status, 201);

  // Unauthorized hospital (hosp2) cannot view or select on hosp1's request
  const unauthApps = await apiRequest(`/api/donations/request/${requestId}`, { token: hosp2.data.token });
  assert.equal(unauthApps.status, 403);

  // Before selection, donor phone is protected (null)
  const appsBefore = await apiRequest(`/api/donations/request/${requestId}`, { token: hosp1.data.token });
  assert.equal(appsBefore.status, 200);
  assert.equal(appsBefore.data.length, 2);
  assert.equal(appsBefore.data[0].donor.phone, null);

  const d1App = appsBefore.data.find(a => a.donor.id === d1.data.user.id);
  const d2App = appsBefore.data.find(a => a.donor.id === d2.data.user.id);

  // Hospital selects d1; d2 is automatically rejected
  const selectRes = await apiRequest(`/api/requests/${requestId}/select`, {
    method: 'POST',
    token: hosp1.data.token,
    body: { applicationId: d1App.id }
  });
  assert.equal(selectRes.status, 200);
  assert.equal(selectRes.data.request.status, 'ASSIGNED');
  assert.equal(selectRes.data.selectedApplication.status, 'SELECTED');
  assert.equal(selectRes.data.rejectedCount, 1);

  // After selection, d1 phone is revealed; new donor (dFar) cannot apply
  const appsAfter = await apiRequest(`/api/donations/request/${requestId}`, { token: hosp1.data.token });
  const selectedAfter = appsAfter.data.find(a => a.id === d1App.id);
  assert.equal(selectedAfter.donor.phone, '9876543210');

  const lateApply = await apiRequest('/api/donations/apply', {
    method: 'POST',
    token: dFar.data.token,
    body: { requestId }
  });
  assert.equal(lateApply.status, 409);

  // Rejected application (d2App) cannot be scheduled or completed
  const badSchedule = await apiRequest(`/api/donations/${d2App.id}`, {
    method: 'PUT',
    token: hosp1.data.token,
    body: { status: 'SCHEDULED', scheduledDate: new Date(Date.now() + 3600 * 1000).toISOString() }
  });
  assert.equal(badSchedule.status, 400);

  // Schedule & complete d1App
  const schedRes = await apiRequest(`/api/donations/${d1App.id}`, {
    method: 'PUT',
    token: hosp1.data.token,
    body: { status: 'SCHEDULED', scheduledDate: new Date(Date.now() + 3600 * 1000).toISOString() }
  });
  assert.equal(schedRes.status, 200);
  assert.equal(schedRes.data.status, 'SCHEDULED');

  const compRes = await apiRequest(`/api/donations/${d1App.id}`, {
    method: 'PUT',
    token: hosp1.data.token,
    body: { status: 'COMPLETED' }
  });
  assert.equal(compRes.status, 200);
  assert.equal(compRes.data.status, 'COMPLETED');

  // Cannot complete a donation twice
  const doubleComp = await apiRequest(`/api/donations/${d1App.id}`, {
    method: 'PUT',
    token: hosp1.data.token,
    body: { status: 'COMPLETED' }
  });
  assert.equal(doubleComp.status, 400);

  // Donor lastDonationDate updated & certificate accessible to donor/hospital, forbidden to d2
  const donorProfile = await DonorProfile.findOne({ userId: d1.data.user.id }).lean();
  assert.ok(donorProfile.lastDonationDate);

  const certRes = await apiRequest(`/api/donations/certificate/${d1App.id}`, { token: d1.data.token });
  assert.equal(certRes.status, 200);
  assert.ok(certRes.data.certificateId);

  const forbiddenCert = await apiRequest(`/api/donations/certificate/${d1App.id}`, { token: d2.data.token });
  assert.equal(forbiddenCert.status, 403);
});

test('Concurrent donor application vs hospital selection prevents late applications', async () => {
  const adminToken = await createAdminAndLogin();
  const hosp = await registerHospital('hconc@test.com', 'Conc Hosp', 'LIC-4001', [86.2012, 22.7673]);
  await apiRequest(`/api/admin/hospitals/${hosp.data.user.id}/verify`, {
    method: 'PUT',
    token: adminToken,
    body: { verify: true }
  });

  const d1 = await registerDonor('dc1@test.com', 'Conc D1', 'B+', [86.202, 22.768]);
  const d2 = await registerDonor('dc2@test.com', 'Conc D2', 'B+', [86.203, 22.769]);

  const reqRes = await apiRequest('/api/requests', {
    method: 'POST',
    token: hosp.data.token,
    body: {
      bloodGroup: 'B+',
      description: 'Concurrency test request',
      requiredBefore: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      radius: 10
    }
  });
  const requestId = reqRes.data.request.id;

  const app1 = await apiRequest('/api/donations/apply', {
    method: 'POST',
    token: d1.data.token,
    body: { requestId }
  });
  const app1Id = app1.data.id;

  // Race: Hospital selects d1 at the exact same moment d2 applies
  const [selectRes, lateApplyRes] = await Promise.all([
    apiRequest(`/api/requests/${requestId}/select`, {
      method: 'POST',
      token: hosp.data.token,
      body: { applicationId: app1Id }
    }),
    apiRequest('/api/donations/apply', {
      method: 'POST',
      token: d2.data.token,
      body: { requestId }
    })
  ]);

  assert.equal(selectRes.status, 200);
  assert.equal(selectRes.data.request.status, 'ASSIGNED');

  // Either d2 got blocked (409) because selection committed first,
  // or if d2 committed before selection, d2 was immediately rejected by selection!
  const allApps = await Donation.find({ requestId }).lean();
  const d2Row = allApps.find(a => a.donorId.toString() === d2.data.user.id);
  if (lateApplyRes.status === 201) {
    assert.equal(d2Row.status, 'REJECTED');
  } else {
    assert.equal(lateApplyRes.status, 409);
    assert.equal(d2Row, undefined);
  }
});

test('Selected donor cancellation, request reopening, re-application without duplicate key error, and expired deadline handling', async () => {
  const adminToken = await createAdminAndLogin();
  const hosp = await registerHospital('hreopen@test.com', 'Reopen Hosp', 'LIC-5001', [86.2012, 22.7673]);
  await apiRequest(`/api/admin/hospitals/${hosp.data.user.id}/verify`, {
    method: 'PUT',
    token: adminToken,
    body: { verify: true }
  });

  const d1 = await registerDonor('dr1@test.com', 'Reopen D1', 'AB+', [86.202, 22.768]);
  const d2 = await registerDonor('dr2@test.com', 'Reopen D2', 'AB+', [86.203, 22.769]);

  const reqRes = await apiRequest('/api/requests', {
    method: 'POST',
    token: hosp.data.token,
    body: {
      bloodGroup: 'AB+',
      description: 'Reopen flow request',
      requiredBefore: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      radius: 10
    }
  });
  const requestId = reqRes.data.request.id;

  const app1 = await apiRequest('/api/donations/apply', { method: 'POST', token: d1.data.token, body: { requestId } });
  const app2 = await apiRequest('/api/donations/apply', { method: 'POST', token: d2.data.token, body: { requestId } });

  await apiRequest(`/api/requests/${requestId}/select`, {
    method: 'POST',
    token: hosp.data.token,
    body: { applicationId: app1.data.id }
  });

  // Selected donor d1 cancels
  const cancelRes = await apiRequest(`/api/donations/${app1.data.id}/cancel`, {
    method: 'PUT',
    token: d1.data.token
  });
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.data.status, 'CANCELLED');

  // Hospital reopens request
  const reopenRes = await apiRequest(`/api/requests/${requestId}/reopen`, {
    method: 'PUT',
    token: hosp.data.token
  });
  assert.equal(reopenRes.status, 200);
  assert.equal(reopenRes.data.request.status, 'OPEN');

  // Previously rejected d2 can re-apply cleanly without violating unique index
  const reapplyRes = await apiRequest('/api/donations/apply', {
    method: 'POST',
    token: d2.data.token,
    body: { requestId }
  });
  assert.equal(reapplyRes.status, 201);
  assert.equal(reapplyRes.data.id, app2.data.id);
  assert.equal(reapplyRes.data.status, 'APPLIED');

  // Expired request transitions to EXPIRED and rejects applications
  await BloodRequest.findByIdAndUpdate(requestId, { requiredBefore: new Date(Date.now() - 60 * 1000) });
  const d3 = await registerDonor('dr3@test.com', 'Expired D3', 'AB+', [86.202, 22.768]);
  const expiredApply = await apiRequest('/api/donations/apply', {
    method: 'POST',
    token: d3.data.token,
    body: { requestId }
  });
  assert.equal(expiredApply.status, 400);
  const expiredDoc = await BloodRequest.findById(requestId).lean();
  assert.equal(expiredDoc.status, 'EXPIRED');
});

test('Transaction rollback: failed transaction leaves zero partial writes in MongoDB', async () => {
  const email = 'rollback@test.com';
  await assert.rejects(async () => {
    await runInTransaction(async (session) => {
      await User.create([{ email, password: 'hashed_password', role: 'DONOR' }], { session });
      throw new Error('Simulated failure inside transaction');
    });
  }, /Simulated failure/);

  const persisted = await User.findOne({ email }).lean();
  assert.equal(persisted, null);
});
