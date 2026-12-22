import React, { useState, useEffect, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { Heart, Users, FileSpreadsheet, ShieldAlert, Award, ArrowRight, Building2, RefreshCw, MapPin } from 'lucide-react';
import CreateRequestForm from '../components/hospital/CreateRequestForm';
import RequestDetailsPanel from '../components/hospital/RequestDetailsPanel';
import LocationModal from '../components/LocationModal';
import api from '../services/api';

const REQUEST_LIST_BADGES = {
  OPEN: 'bg-emerald-950 text-emerald-450 border border-emerald-900/30',
  ASSIGNED: 'bg-blue-950 text-blue-400 border border-blue-900/30',
  COMPLETED: 'bg-amber-950 text-amber-400 border border-amber-900/30',
  EXPIRED: 'bg-slate-800 text-slate-400',
  CANCELLED: 'bg-slate-800 text-slate-400'
};

const HospitalDashboard = () => {
  const location = useLocation();
  const [activeTab, setActiveTab] = useState('overview');

  useEffect(() => {
    setActiveTab(location.hash === '#requests' ? 'manage' : 'overview');
  }, [location.hash]);

  const [profile, setProfile] = useState(null);
  const [stats, setStats] = useState({ activeRequestsCount: 0, completedDonationsCount: 0, pendingApplicationsCount: 0 });
  const [requests, setRequests] = useState([]);

  const [selectedRequest, setSelectedRequest] = useState(null);
  const [applications, setApplications] = useState([]);

  const [bloodGroup, setBloodGroup] = useState('O+');
  const [radius, setRadius] = useState(10);
  const [requiredBefore, setRequiredBefore] = useState('');
  const [description, setDescription] = useState('');

  const [scheduleApptDate, setScheduleApptDate] = useState('');
  const [activeApptId, setActiveApptId] = useState(null);
  const [showLocationModal, setShowLocationModal] = useState(false);

  const [loading, setLoading] = useState(true);
  const [formLoading, setFormLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const fetchRequestDetails = useCallback(async (id) => {
    try {
      setError('');
      const [res, appRes] = await Promise.all([
        api.get(`/requests/${id}`),
        api.get(`/donations/request/${id}`)
      ]);
      setSelectedRequest(res.data.request);
      setApplications(appRes.data || []);
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.error || 'Failed to fetch request details.');
    }
  }, []);

  const loadDashboard = useCallback(async () => {
    try {
      const res = await api.get('/hospitals/dashboard');
      setProfile(res.data.profile);
      setStats(res.data.stats);
      setRequests(res.data.requests || []);
    } catch (err) {
      console.error(err);
      setError('Error loading hospital dashboard data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleRefresh = async () => {
    await loadDashboard();
    if (selectedRequest) {
      await fetchRequestDetails(selectedRequest.id);
    }
  };

  const handleSaveLocation = async ({ latitude, longitude }) => {
    try {
      const res = await api.put('/hospitals/profile', { latitude, longitude });
      setProfile(res.data.profile);
      setSuccess('Hospital location coordinates updated successfully.');
      setTimeout(() => setSuccess(''), 4000);
    } catch (err) {
      throw new Error(err.response?.data?.error || 'Failed to update hospital location.');
    }
  };

  const handleCreateRequest = async (e) => {
    e.preventDefault();
    if (!requiredBefore || !description) {
      setError('Please fill in required before date and details.');
      return;
    }

    setFormLoading(true);
    setError('');
    setSuccess('');

    try {
      const res = await api.post('/requests', {
        bloodGroup,
        requiredBefore,
        radius: Number(radius),
        description
      });

      setSuccess(`Blood request posted and ${res.data.matchedDonorsCount} matching donor(s) notified!`);
      setRequiredBefore('');
      setDescription('');
      await loadDashboard();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to post blood request.');
    } finally {
      setFormLoading(false);
    }
  };

  const selectDonor = async (requestId, applicationId) => {
    setActionLoading(true);
    setError('');
    setSuccess('');
    try {
      await api.post(`/requests/${requestId}/select`, { applicationId });
      setSuccess('Donor selected! Request is now assigned and other applicants were notified.');
      setTimeout(() => setSuccess(''), 4500);
      await fetchRequestDetails(requestId);
      await loadDashboard();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to select donor.');
    } finally {
      setActionLoading(false);
    }
  };

  const reopenRequest = async (requestId) => {
    setActionLoading(true);
    setError('');
    setSuccess('');
    try {
      const res = await api.put(`/requests/${requestId}/reopen`);
      setSuccess(`Blood request reopened! ${res.data.matchedDonorsCount} matching donor(s) notified.`);
      setTimeout(() => setSuccess(''), 4500);
      await fetchRequestDetails(requestId);
      await loadDashboard();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to reopen request.');
    } finally {
      setActionLoading(false);
    }
  };

  const cancelRequest = async (requestId) => {
    setActionLoading(true);
    setError('');
    setSuccess('');
    try {
      await api.put(`/requests/${requestId}/close`);
      setSuccess('Blood request cancelled.');
      setTimeout(() => setSuccess(''), 4000);
      await fetchRequestDetails(requestId);
      await loadDashboard();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to cancel request.');
    } finally {
      setActionLoading(false);
    }
  };

  const updateApplication = async (appId, status, extraBody = {}) => {
    setActionLoading(true);
    setError('');
    setSuccess('');
    try {
      await api.put(`/donations/${appId}`, { status, ...extraBody });
      setSuccess(`Donation application marked as ${status}.`);
      setTimeout(() => setSuccess(''), 4000);

      if (selectedRequest) {
        await fetchRequestDetails(selectedRequest.id);
      }
      await loadDashboard();
      setActiveApptId(null);
    } catch (err) {
      setError(err.response?.data?.error || 'Action failed.');
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-[80vh] items-center justify-center bg-slate-950">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-bloodred-500 border-t-transparent"></div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-6 pt-8 pb-28 bg-slate-950 text-left font-sans relative min-h-[85vh]">
      <div className="absolute top-0 left-10 h-[350px] w-[350px] rounded-full bg-bloodred-900/10 blur-[130px] pointer-events-none"></div>

      {profile && (
        <div className="glass-panel p-6 rounded-2xl border border-slate-800 relative overflow-hidden mb-6 flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-xl">
          <div className="flex items-center space-x-4">
            <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-bloodred-500/20 to-blue-500/20 text-bloodred-400 border border-bloodred-500/30 flex items-center justify-center font-black text-2xl shadow-inner shrink-0">
              <Building2 className="h-8 w-8 text-bloodred-500" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-xl font-extrabold text-white tracking-tight leading-tight">{profile.name}</h2>
                <span className={`px-2.5 py-0.5 rounded-full text-[9px] font-extrabold uppercase border flex items-center gap-1.5 ${
                  profile.isVerified
                    ? 'bg-emerald-950/60 text-emerald-400 border-emerald-800/40'
                    : 'bg-amber-950/60 text-amber-400 border-amber-800/40'
                }`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${profile.isVerified ? 'bg-emerald-400' : 'bg-amber-400'}`}></span>
                  {profile.isVerified ? 'Verified Facility' : 'Verification Pending'}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>License: <b className="font-mono text-slate-300">{profile.licenseNumber}</b></span>
                {profile.address && (
                  <>
                    <span>•</span>
                    <span className="text-slate-400">{profile.address}</span>
                  </>
                )}
                {profile.phone && (
                  <>
                    <span>•</span>
                    <span className="text-slate-400">Tel: {profile.phone}</span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-3 shrink-0">
            <button
              onClick={() => setShowLocationModal(true)}
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-850 border border-slate-800 text-slate-300 hover:text-white transition-all text-xs font-bold flex items-center space-x-2"
              title="Update Facility GPS Coordinates"
            >
              <MapPin className="h-3.5 w-3.5 text-bloodred-400" />
              <span>Location</span>
            </button>
            <button
              onClick={handleRefresh}
              disabled={actionLoading}
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-850 border border-slate-800 text-slate-300 hover:text-white transition-all text-xs font-bold flex items-center space-x-2 disabled:opacity-50"
              title="Refresh Dashboard"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${actionLoading ? 'animate-spin text-bloodred-400' : 'text-slate-400'}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>
      )}

      {profile && !profile.isVerified && (
        <div className="mb-6 p-4 rounded-2xl bg-amber-950/30 border border-amber-900/40 text-amber-300 text-xs flex items-center space-x-3 shadow-lg">
          <ShieldAlert className="h-5 w-5 shrink-0 animate-pulse text-amber-400" />
          <div>
            <h4 className="font-extrabold text-amber-200">Account Awaiting Official Verification</h4>
            <p className="mt-0.5 text-slate-400 leading-relaxed">
              Our administrative team is validating your medical license ({profile.licenseNumber}). You cannot publish public blood requests until approved.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <div className="glass-panel p-5 rounded-2xl border border-slate-800 flex items-center justify-between hover:border-slate-700 transition-all shadow-md">
          <div>
            <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">Active Blood Broadcasts</span>
            <div className="flex items-baseline space-x-2 mt-1">
              <h2 className="text-3xl font-black text-white">{stats.activeRequestsCount}</h2>
              <span className="text-[11px] font-bold text-bloodred-400">Open Needs</span>
            </div>
          </div>
          <div className="h-12 w-12 rounded-2xl bg-bloodred-500/10 border border-bloodred-500/20 text-bloodred-500 flex items-center justify-center shadow-inner">
            <Heart className="h-6 w-6 fill-current animate-pulse-heart" />
          </div>
        </div>

        <div className="glass-panel p-5 rounded-2xl border border-slate-800 flex items-center justify-between hover:border-slate-700 transition-all shadow-md">
          <div>
            <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">Donor Applications</span>
            <div className="flex items-baseline space-x-2 mt-1">
              <h2 className="text-3xl font-black text-white">{stats.pendingApplicationsCount}</h2>
              <span className="text-[11px] font-bold text-blue-400">Awaiting Action</span>
            </div>
          </div>
          <div className="h-12 w-12 rounded-2xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center shadow-inner">
            <Users className="h-6 w-6" />
          </div>
        </div>

        <div className="glass-panel p-5 rounded-2xl border border-slate-800 flex items-center justify-between hover:border-slate-700 transition-all shadow-md">
          <div>
            <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">Completed Transfusions</span>
            <div className="flex items-baseline space-x-2 mt-1">
              <h2 className="text-3xl font-black text-white">{stats.completedDonationsCount}</h2>
              <span className="text-[11px] font-bold text-emerald-400">Recorded</span>
            </div>
          </div>
          <div className="h-12 w-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center shadow-inner">
            <Award className="h-6 w-6" />
          </div>
        </div>
      </div>

      {error && <div className="mb-6 p-3.5 rounded-xl bg-bloodred-900/30 border border-bloodred-800/40 text-bloodred-200 text-xs max-w-5xl">{error}</div>}
      {success && <div className="mb-6 p-3.5 rounded-xl bg-emerald-950/30 border border-emerald-800/40 text-emerald-300 text-xs max-w-5xl">{success}</div>}

      {activeTab === 'overview' && (
        <CreateRequestForm
          bloodGroup={bloodGroup}
          setBloodGroup={setBloodGroup}
          radius={radius}
          setRadius={setRadius}
          requiredBefore={requiredBefore}
          setRequiredBefore={setRequiredBefore}
          description={description}
          setDescription={setDescription}
          formLoading={formLoading}
          isVerified={Boolean(profile?.isVerified)}
          onSubmit={handleCreateRequest}
        />
      )}

      {activeTab === 'manage' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-1 space-y-4">
            <h3 className="text-base font-bold text-slate-200 flex items-center">
              <FileSpreadsheet className="h-5 w-5 text-bloodred-500 mr-2" /> Outgoing Requests
            </h3>

            {requests.length === 0 ? (
              <div className="glass-panel p-6 text-center rounded-2xl border border-slate-800">
                <p className="text-xs text-slate-400">You haven't posted any blood requests yet.</p>
              </div>
            ) : (
              <div className="space-y-3 max-h-[70vh] overflow-y-auto pr-1">
                {requests.map(req => (
                  <div
                    key={req.id}
                    onClick={() => fetchRequestDetails(req.id)}
                    className={`glass-panel p-4 rounded-xl border border-slate-850 cursor-pointer transition-all hover:border-slate-700 text-left flex justify-between items-center ${
                      selectedRequest?.id === req.id ? 'ring-1 ring-bloodred-500 bg-slate-900/50' : ''
                    }`}
                  >
                    <div>
                      <div className="flex items-center space-x-2">
                        <span className="text-xs font-extrabold text-slate-200">{req.bloodGroup} Blood Request</span>
                        <span className={`inline-block px-1.5 py-0.5 rounded text-[8px] font-bold uppercase ${REQUEST_LIST_BADGES[req.status] || REQUEST_LIST_BADGES.CANCELLED}`}>
                          {req.status}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-550 mt-1">Needed Before: {new Date(req.requiredBefore).toLocaleDateString()}</p>
                    </div>
                    <div className="flex items-center space-x-2">
                      <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-[9px] font-semibold text-slate-400">
                        {req._count?.applications || 0} Apps
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-500" />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-2">
            <RequestDetailsPanel
              selectedRequest={selectedRequest}
              applications={applications}
              actionLoading={actionLoading}
              activeApptId={activeApptId}
              setActiveApptId={setActiveApptId}
              scheduleApptDate={scheduleApptDate}
              setScheduleApptDate={setScheduleApptDate}
              onSelectDonor={selectDonor}
              onUpdateApplication={updateApplication}
              onReopenRequest={reopenRequest}
              onCancelRequest={cancelRequest}
            />
          </div>
        </div>
      )}

      {profile && (
        <LocationModal
          isOpen={showLocationModal}
          onClose={() => setShowLocationModal(false)}
          initialLat={profile.latitude}
          initialLon={profile.longitude}
          onSave={handleSaveLocation}
        />
      )}
    </div>
  );
};

export default HospitalDashboard;
