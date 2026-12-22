import React from 'react';
import { PlusCircle } from 'lucide-react';

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

const CreateRequestForm = ({
  bloodGroup,
  setBloodGroup,
  radius,
  setRadius,
  requiredBefore,
  setRequiredBefore,
  description,
  setDescription,
  formLoading,
  isVerified,
  onSubmit
}) => {
  return (
    <div className="max-w-3xl">
      <div className="glass-panel p-6 rounded-2xl border border-slate-800">
        <h3 className="text-base font-bold text-slate-200 flex items-center mb-5">
          <PlusCircle className="h-5 w-5 text-bloodred-500 mr-2" /> Publish Blood Request
        </h3>

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">Blood Group</label>
              <select
                value={bloodGroup}
                onChange={(e) => setBloodGroup(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none"
              >
                {BLOOD_GROUPS.map(bg => (
                  <option key={bg} value={bg}>{bg}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">Search Radius (km)</label>
              <input
                type="number"
                min="1"
                max="500"
                required
                value={radius}
                onChange={(e) => setRadius(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-550 mb-1.5">Needed Before (Deadline)</label>
            <input
              type="datetime-local"
              required
              value={requiredBefore}
              onChange={(e) => setRequiredBefore(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-550 mb-1.5">Request Details *</label>
            <textarea
              rows="4"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Write clear clinical instructions (e.g., blood bank counter, patient ward, timing). One donor is selected per request."
              className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={formLoading || !isVerified}
            className="w-full py-2.5 rounded-xl bg-bloodred-500 hover:bg-bloodred-600 text-white font-bold text-xs shadow-lg shadow-bloodred-500/10 transition-colors disabled:opacity-50"
          >
            {formLoading ? 'Publishing & Matching...' : 'Publish Request'}
          </button>
        </form>
      </div>
    </div>
  );
};

export default CreateRequestForm;
