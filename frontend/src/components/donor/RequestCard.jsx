import React from 'react';
import { MapPin } from 'lucide-react';

const RequestCard = ({
  req,
  hasApplied,
  isExpired,
  isEligible,
  actionLoading,
  onApply,
  fullHeight = false
}) => {
  const applyDisabled = actionLoading || hasApplied || isExpired || !isEligible;

  return (
    <div
      className={`glass-panel p-5 rounded-2xl border border-slate-800 relative overflow-hidden transition-all duration-300 hover:border-slate-700 ${
        fullHeight ? 'flex flex-col justify-between' : ''
      }`}
    >
      <div>
        <div className="flex justify-between items-start mb-3">
          <div>
            <div className="flex items-center space-x-2">
              <span className="text-xs font-black text-slate-200">{req.hospitalName}</span>
              {isExpired && (
                <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 text-[8px] font-bold uppercase">
                  Expired
                </span>
              )}
            </div>
            <span className="text-[9px] text-slate-500 flex items-center mt-0.5">
              <MapPin className="h-2.5 w-2.5 mr-0.5 text-slate-400" /> {req.hospitalAddress} ({req.distance} km away)
            </span>
          </div>
          <div className="text-right shrink-0">
            <span className="text-[10px] font-black text-bloodred-400 block">1 Donor Needed</span>
            <span className="text-[9px] text-slate-500 font-bold">Group {req.bloodGroup}</span>
          </div>
        </div>

        <p className="text-xs text-slate-350 bg-slate-950/40 p-3 rounded-xl leading-relaxed mb-4 border border-slate-900/60">
          {req.description}
        </p>
      </div>

      <div className="flex justify-between items-center pt-3 border-t border-slate-900 mt-2">
        <span className="text-[10px] text-slate-500">
          Needed by: {new Date(req.requiredBefore).toLocaleString()}
        </span>

        {hasApplied ? (
          <button
            disabled
            className="px-4 py-1.5 rounded-xl bg-slate-900 text-slate-500 font-bold text-[10px] border border-slate-850 cursor-not-allowed"
          >
            Applied
          </button>
        ) : (
          <button
            onClick={() => onApply(req.id)}
            disabled={applyDisabled}
            className="px-4 py-1.5 rounded-xl bg-bloodred-500 hover:bg-bloodred-600 text-white font-bold text-[10px] shadow-md shadow-bloodred-500/10 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isExpired ? 'Expired' : 'Apply to Donate'}
          </button>
        )}
      </div>
    </div>
  );
};

export default RequestCard;
