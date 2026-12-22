import React from 'react';
import { Award, Download } from 'lucide-react';

const CertificateModal = ({ certificate, onClose }) => {
  if (!certificate) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-md px-4 py-6 font-sans">
      <div className="glass-panel max-w-2xl w-full p-8 rounded-3xl border border-slate-800 text-center relative overflow-hidden bg-slate-900/90 shadow-2xl">
        <div className="absolute inset-4 border-2 border-dashed border-amber-600/30 rounded-2xl pointer-events-none"></div>

        <button
          onClick={onClose}
          className="absolute top-6 right-6 px-2.5 py-1 rounded-lg bg-slate-955 hover:bg-slate-900 border border-slate-800 text-slate-455 hover:text-white text-xs font-bold"
        >
          Close
        </button>

        <div className="my-6">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-amber-500/10 text-amber-500 mb-4 border border-amber-500/20">
            <Award className="h-8 w-8" />
          </div>
          <h1 className="font-serif text-2xl font-bold text-amber-500 tracking-wide">CERTIFICATE OF BLOOD DONATION</h1>
          <p className="text-[9px] tracking-widest text-slate-400 uppercase mt-1">Granted by BloodLink Platform</p>

          <div className="h-[1px] w-28 bg-gradient-to-r from-transparent via-amber-500 to-transparent mx-auto my-6"></div>

          <p className="text-xs text-slate-350 italic">This is certified to acknowledge that</p>
          <h2 className="text-xl font-bold text-white mt-2 mb-1">{certificate.donor.name}</h2>
          <p className="text-[10px] text-slate-400 leading-normal max-w-md mx-auto">
            has voluntarily and selflessly donated <b>{certificate.bloodGroup}</b> blood to assist emergency medical response.
          </p>

          <div className="grid grid-cols-2 gap-4 max-w-md mx-auto my-8 text-left p-4 rounded-xl bg-slate-950/80 border border-slate-850">
            <div>
              <span className="text-[9px] uppercase tracking-wider text-slate-500 block">Administered At</span>
              <span className="text-xs font-bold text-slate-200">{certificate.hospital.name}</span>
              <span className="text-[10px] text-slate-455 block mt-0.5">{certificate.hospital.address}</span>
            </div>
            <div>
              <span className="text-[9px] uppercase tracking-wider text-slate-500 block">Date of Donation</span>
              <span className="text-xs font-bold text-slate-200">{new Date(certificate.completedAt).toLocaleDateString()}</span>
              <span className="text-[10px] text-slate-455 block mt-0.5">
                Time: {new Date(certificate.completedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
          </div>

          <div className="flex justify-between items-center max-w-md mx-auto text-left text-[9px] text-slate-500">
            <span>Verification ID: <b className="text-slate-400">{certificate.certificateId}</b></span>
            <span>Hospital Reg License: {certificate.hospital.licenseNumber}</span>
          </div>
        </div>

        <button
          onClick={() => window.print()}
          className="mt-4 px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs shadow-lg shadow-amber-500/10 flex items-center space-x-1.5 mx-auto transition-colors"
        >
          <Download className="h-4 w-4" />
          <span>Print Certificate</span>
        </button>
      </div>
    </div>
  );
};

export default CertificateModal;
