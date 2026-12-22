import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useLocation } from 'react-router-dom';
import { Heart, ToggleLeft, ToggleRight, Info, Map, Layers, ChevronDown, ChevronUp, Navigation, MapPin } from 'lucide-react';
import MapView from '../components/MapView';
import LocationModal from '../components/LocationModal';
import RequestCard from '../components/donor/RequestCard';
import DonationHistoryTable from '../components/donor/DonationHistoryTable';
import CertificateModal from '../components/donor/CertificateModal';
import api from '../services/api';

const DonorDashboard = () => {
  const { refreshUser } = useAuth();
  const location = useLocation();

  const [activeTab, setActiveTab] = useState('feed');
  const [showMap, setShowMap] = useState(true);
  const [viewLayout, setViewLayout] = useState('split');

  const [profile, setProfile] = useState(null);
  const [preliminaryEligibility, setPreliminaryEligibility] = useState({ eligible: true });
  const [nearbyRequests, setNearbyRequests] = useState([]);
  const [history, setHistory] = useState([]);
  const [selectedCertificate, setSelectedCertificate] = useState(null);
  const [showLocationModal, setShowLocationModal] = useState(false);

  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    setActiveTab(location.hash === '#history' ? 'history' : 'feed');
  }, [location.hash]);

  const loadData = async () => {
    try {
      setError('');
      const [dashRes, histRes] = await Promise.all([
        api.get('/users/dashboard'),
        api.get('/users/history')
      ]);
      setProfile(dashRes.data.donorProfile);
      setPreliminaryEligibility(dashRes.data.preliminaryEligibility || { eligible: true });
      setNearbyRequests(dashRes.data.nearbyRequests || []);
      setHistory(histRes.data || []);
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.error || 'Failed to load dashboard data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const toggleAvailability = async () => {
    if (!profile) return;
    try {
      const updatedAvail = !profile.availability;
      const res = await api.put('/users/profile', { availability: updatedAvail });
      setProfile(res.data);
      setSuccessMsg(`Availability status updated to ${updatedAvail ? 'Available' : 'Unavailable'}.`);
      setTimeout(() => setSuccessMsg(''), 4000);
      refreshUser();
    } catch (err) {
      console.error(err);
      setError('Failed to update availability status.');
    }
  };

  const handleApply = async (requestId) => {
    setActionLoading(true);
    setError('');
    setSuccessMsg('');
    try {
      await api.post('/donations/apply', { requestId });
      setSuccessMsg('Application submitted successfully! Hospital has been notified.');
      setTimeout(() => setSuccessMsg(''), 5000);
      loadData();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to submit donation application.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCancelApplication = async (donationId) => {
    setActionLoading(true);
    setError('');
    setSuccessMsg('');
    try {
      await api.put(`/donations/${donationId}/cancel`);
      setSuccessMsg('Donation application cancelled.');
      setTimeout(() => setSuccessMsg(''), 4000);
      loadData();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to cancel donation application.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleSaveLocation = async ({ latitude, longitude }) => {
    try {
      const res = await api.put('/users/profile', { latitude, longitude });
      setProfile(res.data);
      setSuccessMsg('Location coordinates updated successfully.');
      setTimeout(() => setSuccessMsg(''), 4000);
      refreshUser();
      await loadData();
    } catch (err) {
      throw new Error(err.response?.data?.error || 'Failed to update location.');
    }
  };

  const viewCertificate = async (donationId) => {
    try {
      const res = await api.get(`/donations/certificate/${donationId}`);
      setSelectedCertificate(res.data);
    } catch (err) {
      alert('Error fetching certificate: ' + (err.response?.data?.error || err.message));
    }
  };

  if (loading) {
    return (
      <div className="flex h-[80vh] items-center justify-center bg-slate-950">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-bloodred-500 border-t-transparent"></div>
      </div>
    );
  }

  const mapMarkers = nearbyRequests.map(r => ({
    name: r.hospitalName,
    latitude: r.hospitalLatitude,
    longitude: r.hospitalLongitude,
    bloodGroup: r.bloodGroup,
    distance: r.distance
  }));

  const completedDonationsCount = history.filter(h => h.status === 'COMPLETED').length;
  const pendingApplicationsCount = history.filter(h => ['APPLIED', 'SELECTED', 'SCHEDULED'].includes(h.status)).length;
  const nowMs = Date.now();

  return (
    <div className="max-w-7xl mx-auto px-6 pt-8 pb-28 bg-slate-950 text-left font-sans relative min-h-[85vh]">
      <div className="absolute top-0 right-10 h-[300px] w-[300px] rounded-full bg-bloodred-900/10 blur-[120px] pointer-events-none"></div>

      {error && <div className="mb-5 p-3.5 rounded-xl bg-bloodred-900/30 border border-bloodred-800/40 text-bloodred-200 text-xs">{error}</div>}
      {successMsg && <div className="mb-5 p-3.5 rounded-xl bg-emerald-950/30 border border-emerald-800/40 text-emerald-300 text-xs">{successMsg}</div>}

      {profile && (
        <div className="glass-panel p-6 rounded-2xl border border-slate-800 relative overflow-hidden mb-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-center space-x-4">
            <div className="h-16 w-16 rounded-2xl bg-bloodred-500/10 text-bloodred-500 border border-bloodred-500/20 font-black text-2xl flex items-center justify-center">
              {profile.bloodGroup}
            </div>
            <div>
              <div className="flex items-center space-x-2.5">
                <h2 className="text-xl font-extrabold text-white leading-tight">{profile.name}</h2>
                <span className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-850 text-[9px] font-bold text-slate-400">DONOR</span>
              </div>
              <p className="text-xs text-slate-455 mt-1 leading-normal">
                {profile.address || 'Location coordinates saved'} | Age: {profile.age} yrs | Weight: {profile.weight} kg
              </p>
              <button
                type="button"
                onClick={() => setShowLocationModal(true)}
                className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-bold text-bloodred-400 hover:text-bloodred-300"
              >
                <MapPin className="h-3 w-3" />
                <span>Update Location ({profile.latitude?.toFixed(4)}, {profile.longitude?.toFixed(4)})</span>
              </button>
            </div>
          </div>

          <div className="flex items-center space-x-6 shrink-0 bg-slate-900/40 border border-slate-850 p-4 rounded-xl">
            <div className="text-center px-2">
              <span className="text-[10px] text-slate-500 font-bold block uppercase tracking-wider">Completed</span>
              <span className="text-2xl font-black text-white">{completedDonationsCount}</span>
            </div>
            <div className="h-8 w-[1px] bg-slate-800"></div>
            <div className="text-center px-2">
              <span className="text-[10px] text-slate-500 font-bold block uppercase tracking-wider">Pending</span>
              <span className="text-2xl font-black text-white">{pendingApplicationsCount}</span>
            </div>
            <div className="h-8 w-[1px] bg-slate-800"></div>
            <div>
              <span className="text-[10px] text-slate-500 font-bold block uppercase tracking-wider mb-1">Status</span>
              <button onClick={toggleAvailability} className="focus:outline-none block">
                {profile.availability ? (
                  <span className="flex items-center text-emerald-400 font-bold text-xs space-x-1 hover:text-emerald-300">
                    <ToggleRight className="h-5 w-5" /> <span>Active</span>
                  </span>
                ) : (
                  <span className="flex items-center text-slate-500 font-bold text-xs space-x-1 hover:text-slate-400">
                    <ToggleLeft className="h-5 w-5" /> <span>Busy</span>
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {!preliminaryEligibility.eligible && (
        <div className="mb-6 p-3.5 rounded-2xl bg-amber-950/30 border border-amber-900/40 text-amber-300 text-xs">
          <b>Preliminary Eligibility Notice:</b> {preliminaryEligibility.reason} (Final medical clearance is always performed by hospital staff.)
        </div>
      )}

      {activeTab === 'feed' ? (
        <div className="space-y-6">
          <div className="glass-panel p-4 rounded-2xl border border-slate-800 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center space-x-3">
              <div className="h-9 w-9 rounded-xl bg-bloodred-500/10 border border-bloodred-500/20 flex items-center justify-center text-bloodred-500">
                <Navigation className="h-5 w-5 animate-pulse" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                  Live Matching Feed & Coverage
                  <span className="flex h-2 w-2 relative">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                  </span>
                </h3>
                <p className="text-[11px] text-slate-400">
                  {nearbyRequests.length} matching hospital request(s) within radius (preliminary screening only)
                </p>
              </div>
            </div>

            <div className="flex items-center space-x-2">
              {showMap && (
                <div className="hidden sm:flex items-center bg-slate-900 border border-slate-800 rounded-xl p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setViewLayout('radar')}
                    className={`px-3 py-1 rounded-lg font-bold text-[11px] transition-colors flex items-center gap-1.5 ${
                      viewLayout === 'radar' ? 'bg-bloodred-500 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Layers className="h-3 w-3" /> Top Radar
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewLayout('split')}
                    className={`px-3 py-1 rounded-lg font-bold text-[11px] transition-colors flex items-center gap-1.5 ${
                      viewLayout === 'split' ? 'bg-bloodred-500 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Map className="h-3 w-3" /> Split View
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowMap(prev => !prev)}
                className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-850 border border-slate-800 text-slate-300 font-bold text-xs flex items-center gap-1.5 transition-colors"
              >
                <Map className="h-3.5 w-3.5 text-bloodred-400" />
                <span>{showMap ? 'Hide Map' : 'Show Map'}</span>
                {showMap ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          {showMap && viewLayout === 'radar' && profile && (
            <div className="glass-panel p-4 rounded-2xl border border-slate-800 space-y-3">
              <div className="rounded-xl overflow-hidden border border-slate-800">
                <MapView
                  latitude={profile.latitude}
                  longitude={profile.longitude}
                  markers={mapMarkers}
                  radius={nearbyRequests[0]?.radius || 10}
                  centerLabel="Your Location"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 px-2 pt-1 text-xs">
                <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-400">
                  <span className="flex items-center space-x-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-bloodred-500 inline-block"></span>
                    <span className="text-slate-300">Active Hospital Requests</span>
                  </span>
                  <span className="flex items-center space-x-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-blue-500 inline-block"></span>
                    <span className="text-slate-300">Your Registered GPS Pin</span>
                  </span>
                  <span className="flex items-center space-x-1.5">
                    <span className="h-2.5 w-2.5 rounded-full border border-bloodred-400/80 bg-bloodred-500/10 inline-block"></span>
                    <span className="text-slate-300">Coverage Radius ({nearbyRequests[0]?.radius || 10} km)</span>
                  </span>
                </div>
              </div>
            </div>
          )}

          {viewLayout === 'split' && showMap && profile ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-5 space-y-3 lg:sticky lg:top-20">
                <div className="rounded-2xl overflow-hidden border border-slate-800">
                  <MapView
                    latitude={profile.latitude}
                    longitude={profile.longitude}
                    markers={mapMarkers}
                    radius={nearbyRequests[0]?.radius || 10}
                    centerLabel="Your Location"
                  />
                </div>
                <div className="glass-panel p-3.5 rounded-xl border border-slate-850 text-xs space-y-2">
                  <h5 className="font-bold text-slate-200 text-[11px]">Map Legend</h5>
                  <div className="flex items-center space-x-2 text-[10px] text-slate-400">
                    <span className="h-2 w-2 rounded-full bg-bloodred-500 inline-block"></span>
                    <span>Hospital Blood Needs</span>
                  </div>
                  <div className="flex items-center space-x-2 text-[10px] text-slate-400">
                    <span className="h-2 w-2 rounded-full bg-blue-500 inline-block"></span>
                    <span>Your GPS Coordinate</span>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-slate-200 flex items-center">
                    <Heart className="h-5 w-5 text-bloodred-500 mr-2 animate-pulse-heart" /> Matching Blood Requests
                  </h3>
                  <span className="px-2 py-0.5 rounded-lg bg-slate-900 border border-slate-850 text-[10px] font-bold text-slate-400">
                    {nearbyRequests.length} matching found
                  </span>
                </div>

                {nearbyRequests.length === 0 ? (
                  <div className="glass-panel p-10 text-center rounded-2xl border border-slate-800">
                    <Info className="mx-auto h-8 w-8 text-slate-600 mb-2.5" />
                    <p className="text-xs font-bold text-slate-400">No active matching blood requests found nearby.</p>
                    <p className="text-[10px] text-slate-500 mt-1">Make sure you are within the radius and your blood group matches.</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {nearbyRequests.map(req => {
                      const hasApplied = history.some(item => item.requestId === req.id && item.status !== 'REJECTED');
                      const isExpired = new Date(req.requiredBefore).getTime() <= nowMs;
                      return (
                        <RequestCard
                          key={req.id}
                          req={req}
                          hasApplied={hasApplied}
                          isExpired={isExpired}
                          isEligible={preliminaryEligibility.eligible}
                          actionLoading={actionLoading}
                          onApply={handleApply}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-200 flex items-center">
                  <Heart className="h-5 w-5 text-bloodred-500 mr-2 animate-pulse-heart" /> Matching Blood Requests
                </h3>
                <span className="px-2 py-0.5 rounded-lg bg-slate-900 border border-slate-850 text-[10px] font-bold text-slate-400">
                  {nearbyRequests.length} matching found
                </span>
              </div>

              {nearbyRequests.length === 0 ? (
                <div className="glass-panel p-10 text-center rounded-2xl border border-slate-800">
                  <Info className="mx-auto h-8 w-8 text-slate-600 mb-2.5" />
                  <p className="text-xs font-bold text-slate-400">No active matching blood requests found nearby.</p>
                  <p className="text-[10px] text-slate-500 mt-1">Make sure you are within the radius and your blood group matches.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {nearbyRequests.map(req => {
                    const hasApplied = history.some(item => item.requestId === req.id && item.status !== 'REJECTED');
                    const isExpired = new Date(req.requiredBefore).getTime() <= nowMs;
                    return (
                      <RequestCard
                        key={req.id}
                        req={req}
                        hasApplied={hasApplied}
                        isExpired={isExpired}
                        isEligible={preliminaryEligibility.eligible}
                        actionLoading={actionLoading}
                        onApply={handleApply}
                        fullHeight
                      />
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <DonationHistoryTable
          history={history}
          actionLoading={actionLoading}
          onCancel={handleCancelApplication}
          onViewCertificate={viewCertificate}
        />
      )}

      <CertificateModal
        certificate={selectedCertificate}
        onClose={() => setSelectedCertificate(null)}
      />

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

export default DonorDashboard;
