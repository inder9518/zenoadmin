import React from 'react';

export const AmbientBackground: React.FC = () => {
  return (
    <div className="fixed inset-0 pointer-events-none overflow-hidden -z-10 bg-[#e8edf5]">
      {/* Soft Neumorphic Radial Surface Lighting */}
      <div
        className="absolute inset-0 opacity-90"
        style={{
          backgroundImage: `
            radial-gradient(at 15% 15%, rgba(255, 255, 255, 0.72) 0px, transparent 50%),
            radial-gradient(at 85% 20%, rgba(224, 242, 254, 0.45) 0px, transparent 50%),
            radial-gradient(at 50% 50%, rgba(232, 237, 245, 0.5) 0px, transparent 60%),
            radial-gradient(at 80% 85%, rgba(203, 213, 225, 0.35) 0px, transparent 50%)
          `
        }}
      />
    </div>
  );
};
