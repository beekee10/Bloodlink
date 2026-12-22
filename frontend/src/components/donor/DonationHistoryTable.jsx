import React from 'react';
import { Award, Eye } from 'lucide-react';

const STATUS_BADGE_CLASSES = {
  COMPLETED: 'bg-emerald-950 text-emerald-450 border border-emerald-900/30',
  SCHEDULED: 'bg-blue-950 text-blue-450 border border-blue-900/30',
  SELECTED: 'bg-amber-950 text-amber-400 border border-amber-900/30',
  REJECTED: 'bg-bloodred-950 text-bloodred-450 border border-bloodred-900/30',
  CANCELLED: 'bg-bloodred-950 text-bloodred-450 border border-bloodred-900/30',
  APPLIED: 'bg-slate-800 text-slate-400 border border-slate-700/50'
};

const DonationHistoryTable = ({
  history,
  actionLoading,
  onCancel,
  onViewCertificate
}) => {
  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center mb-2">
        <div>
          <h3 className="text-base font-bold text-slate-200 flex items-center">
            <Award className="h-5 w-5 text-bloodred-500 mr-2" /> Donation History & Credentials
          </h3>
          <p className="text-xs text-slate-500">Track and download certificates for all your local blood donation workflows</p>
        </div>
      </div>

      {history.length === 0 ? (
        <div className="glass-panel p-12 text-center rounded-2xl border border-slate-800 max-w-4xl mx-auto">
          <Award className="mx-auto h-10 w-10 text-slate-700 mb-3" />
          <p className="text-xs font-bold text-slate-400">No donation applications logged yet.</p>
          <p className="text-[10px] text-slate-500 mt-1">Once you apply and complete a donation request, your logs and digital certificate will appear here.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-850 bg-slate-900/10">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-slate-900 border-b border-slate-850 text-[10px] uppercase font-bold text-slate-455">
              <tr>
                <th className="px-6 py-4">Hospital Name</th>
                <th className="px-6 py-4">Blood Group</th>
                <th className="px-6 py-4">Date Applied</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4 text-right">Actions / Credentials</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-850">
              {history.map(item => (
                <tr key={item.id} className="hover:bg-slate-850/30 transition-colors">
                  <td className="px-6 py-4.5 font-bold text-slate-350">{item.hospitalName}</td>
                  <td className="px-6 py-4 font-black text-bloodred-400">{item.request?.bloodGroup || 'O+'}</td>
                  <td className="px-6 py-4 text-slate-455">{new Date(item.createdAt).toLocaleDateString()}</td>
                  <td className="px-6 py-4">
                    <span className={`inline-block px-2 py-0.5 rounded-md text-[9px] font-bold ${STATUS_BADGE_CLASSES[item.status] || STATUS_BADGE_CLASSES.APPLIED}`}>
                      {item.status}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-right">
                    {item.status === 'COMPLETED' && (
                      <button
                        onClick={() => onViewCertificate(item.id)}
                        className="px-3 py-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-500 text-[10px] font-bold flex items-center space-x-1.5 ml-auto border border-amber-500/20 transition-all"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Download Certificate</span>
                      </button>
                    )}
                    {item.status === 'SCHEDULED' && (
                      <div className="flex items-center justify-end space-x-2">
                        <span className="text-[10px] text-blue-400 font-bold inline-block px-2 py-1 bg-blue-950/20 border border-blue-900/30 rounded-md">
                          📅 Appt: {new Date(item.scheduledDate).toLocaleDateString()}
                        </span>
                        <button
                          onClick={() => onCancel(item.id)}
                          disabled={actionLoading}
                          className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-bloodred-400 text-[10px] font-bold border border-slate-800"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                    {item.status === 'SELECTED' && (
                      <div className="flex items-center justify-end space-x-2">
                        <span className="text-[10px] text-amber-400 font-bold">Selected! Awaiting schedule</span>
                        <button
                          onClick={() => onCancel(item.id)}
                          disabled={actionLoading}
                          className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-bloodred-400 text-[10px] font-bold border border-slate-800"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                    {item.status === 'APPLIED' && (
                      <div className="flex items-center justify-end space-x-2">
                        <span className="text-[10px] text-slate-500 italic">Awaiting hospital selection</span>
                        <button
                          onClick={() => onCancel(item.id)}
                          disabled={actionLoading}
                          className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-bloodred-400 text-[10px] font-bold border border-slate-800"
                        >
                          Withdraw
                        </button>
                      </div>
                    )}
                    {item.status === 'REJECTED' && (
                      <span className="text-[10px] text-slate-500 block">Not selected for request</span>
                    )}
                    {item.status === 'CANCELLED' && (
                      <span className="text-[10px] text-slate-500 block">Cancelled by you</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default DonationHistoryTable;
