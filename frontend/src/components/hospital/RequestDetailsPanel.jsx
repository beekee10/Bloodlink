import React from 'react';
import { Calendar, CheckCircle, Award, Info } from 'lucide-react';

const REQUEST_STATUS_STYLES = {
  OPEN: 'bg-emerald-950 text-emerald-400 border border-emerald-900/30',
  ASSIGNED: 'bg-blue-950 text-blue-400 border border-blue-900/30',
  COMPLETED: 'bg-amber-950 text-amber-400 border border-amber-900/30',
  EXPIRED: 'bg-slate-800 text-slate-400 border border-slate-700',
  CANCELLED: 'bg-slate-800 text-slate-400 border border-slate-700'
};

const APP_STATUS_STYLES = {
  COMPLETED: 'bg-emerald-950 text-emerald-400',
  SCHEDULED: 'bg-blue-950 text-blue-400',
  SELECTED: 'bg-amber-950 text-amber-400',
  REJECTED: 'bg-bloodred-950 text-bloodred-400',
  CANCELLED: 'bg-bloodred-950 text-bloodred-400',
  APPLIED: 'bg-slate-800 text-slate-355'
};

const RequestDetailsPanel = ({
  selectedRequest,
  applications,
  actionLoading,
  activeApptId,
  setActiveApptId,
  scheduleApptDate,
  setScheduleApptDate,
  onSelectDonor,
  onUpdateApplication,
  onReopenRequest,
  onCancelRequest
}) => {
  if (!selectedRequest) {
    return (
      <div className="glass-panel p-12 text-center rounded-2xl border border-slate-800 h-full flex flex-col items-center justify-center">
        <Info className="h-10 w-10 text-slate-700 mb-3" />
        <h4 className="text-xs font-bold text-slate-400">No Request Selected</h4>
        <p className="text-[10px] text-slate-500 mt-1 max-w-sm">
          Please select an outgoing request from the list on the left to review submitted applications.
        </p>
      </div>
    );
  }

  const canReopen =
    selectedRequest.status === 'ASSIGNED' &&
    new Date(selectedRequest.requiredBefore).getTime() > Date.now() &&
    !applications.some(a => ['SELECTED', 'SCHEDULED', 'COMPLETED'].includes(a.status));

  return (
    <div className="glass-panel p-6 rounded-2xl border border-slate-800 space-y-6 pt-5">
      <div className="flex justify-between items-start border-b border-slate-850 pb-4">
        <div>
          <div className="flex items-center space-x-2">
            <h3 className="font-extrabold text-sm text-slate-200">Request Details: {selectedRequest.bloodGroup} blood</h3>
            <span className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase ${REQUEST_STATUS_STYLES[selectedRequest.status] || REQUEST_STATUS_STYLES.CANCELLED}`}>
              {selectedRequest.status}
            </span>
          </div>
          <p className="text-[10px] text-slate-500 mt-1">
            Radius: {selectedRequest.radius} km • Deadline: {new Date(selectedRequest.requiredBefore).toLocaleString()}
          </p>
        </div>
        <div className="flex items-center space-x-2">
          {canReopen && (
            <button
              onClick={() => onReopenRequest(selectedRequest.id)}
              disabled={actionLoading}
              className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold transition-colors disabled:opacity-50"
            >
              Reopen Request
            </button>
          )}
          {(selectedRequest.status === 'OPEN' || selectedRequest.status === 'ASSIGNED') && (
            <button
              onClick={() => onCancelRequest(selectedRequest.id)}
              disabled={actionLoading}
              className="px-2.5 py-1 rounded-lg bg-slate-950 hover:bg-slate-900 text-slate-400 text-[10px] hover:text-bloodred-400 border border-slate-850 transition-colors disabled:opacity-50"
            >
              Cancel Request
            </button>
          )}
        </div>
      </div>

      <p className="text-[10px] text-slate-400 bg-slate-950/60 border border-slate-900 rounded-xl px-3 py-2">
        Note: Automated checks are preliminary only. Final medical eligibility and blood compatibility must be verified by qualified hospital staff before donation.
      </p>

      <div className="space-y-3 text-left">
        <h4 className="text-xs font-bold text-slate-350 flex items-center">
          <Calendar className="h-4 w-4 text-blue-500 mr-1.5" /> Submitted Applications
        </h4>

        {applications.length === 0 ? (
          <p className="text-[10px] text-slate-500 italic bg-slate-950/45 p-4 rounded-xl text-center">
            Awaiting donor applications for this request.
          </p>
        ) : (
          <div className="space-y-3">
            {applications.map(app => (
              <div key={app.id} className="p-4 rounded-xl bg-slate-950 border border-slate-900 text-xs">
                <div className="flex justify-between items-start mb-2">
                  <div>
                    <h5 className="font-bold text-slate-300">{app.donor.name} ({app.donor.bloodGroup})</h5>
                    <span className="text-[9px] text-slate-550">
                      Contact: {app.donor.phone || 'Revealed upon selection'} | Age: {app.donor.age} yrs | Weight: {app.donor.weight} kg
                    </span>
                  </div>
                  <span className={`px-2 py-0.5 rounded text-[9px] font-bold ${APP_STATUS_STYLES[app.status] || APP_STATUS_STYLES.APPLIED}`}>
                    {app.status}
                  </span>
                </div>

                {app.status === 'APPLIED' && selectedRequest.status === 'OPEN' && (
                  <div className="flex space-x-2 pt-2 border-t border-slate-900">
                    <button
                      onClick={() => onSelectDonor(selectedRequest.id, app.id)}
                      disabled={actionLoading}
                      className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded text-[10px] disabled:opacity-50"
                    >
                      Select Donor
                    </button>
                    <button
                      onClick={() => onUpdateApplication(app.id, 'REJECTED')}
                      disabled={actionLoading}
                      className="px-3 py-1 bg-slate-900 hover:bg-slate-855 text-slate-450 rounded text-[10px] disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </div>
                )}

                {app.status === 'SELECTED' && (
                  <div className="flex space-x-2 pt-2 border-t border-slate-900">
                    {activeApptId === app.id ? (
                      <div className="w-full flex items-end space-x-2">
                        <div className="flex-1">
                          <span className="text-[9px] text-slate-500 block mb-1">Pick Appointment Date</span>
                          <input
                            type="datetime-local"
                            value={scheduleApptDate}
                            onChange={(e) => setScheduleApptDate(e.target.value)}
                            className="w-full px-2 py-1 bg-slate-900 border border-slate-800 text-[10px] rounded text-white focus:outline-none"
                          />
                        </div>
                        <button
                          onClick={() => onUpdateApplication(app.id, 'SCHEDULED', { scheduledDate: scheduleApptDate })}
                          disabled={actionLoading}
                          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[10px] font-bold"
                        >
                          Save Date
                        </button>
                        <button
                          onClick={() => setActiveApptId(null)}
                          className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-slate-400 rounded-lg text-[10px]"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          onClick={() => {
                            setActiveApptId(app.id);
                            setScheduleApptDate('');
                          }}
                          className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded text-[10px]"
                        >
                          Schedule Appointment
                        </button>
                        <button
                          onClick={() => onUpdateApplication(app.id, 'COMPLETED')}
                          disabled={actionLoading}
                          className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded text-[10px]"
                        >
                          Confirm Completed
                        </button>
                      </>
                    )}
                  </div>
                )}

                {app.status === 'SCHEDULED' && (
                  <div className="pt-2.5 border-t border-slate-900 flex justify-between items-center text-[10px]">
                    <span className="text-slate-400">📅 Scheduled: <b>{new Date(app.scheduledDate).toLocaleString()}</b></span>
                    <button
                      onClick={() => onUpdateApplication(app.id, 'COMPLETED')}
                      disabled={actionLoading}
                      className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded text-[10px] flex items-center space-x-1"
                    >
                      <CheckCircle className="h-3 w-3" />
                      <span>Confirm Completed Donation</span>
                    </button>
                  </div>
                )}

                {app.status === 'COMPLETED' && (
                  <div className="pt-2 border-t border-slate-900 text-[10px] text-emerald-400 flex items-center">
                    <Award className="h-3.5 w-3.5 mr-1" /> Donation successfully recorded. Certificate issued to donor.
                  </div>
                )}

                {app.status === 'CANCELLED' && (
                  <div className="pt-2 border-t border-slate-900 text-[10px] text-amber-400">
                    Donor cancelled this application. You can reopen the request if its deadline has not passed.
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default RequestDetailsPanel;
