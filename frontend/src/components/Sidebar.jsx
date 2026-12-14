import React from "react";
import {
  Clapperboard,
  Cloud,
  Film,
  HardDrive,
  Layers,
  LogOut,
  Settings,
  Youtube,
} from "lucide-react";

const NAV_ITEMS = [
  { id: "studio", label: "Create Studio", shortLabel: "Studio", icon: Clapperboard },
  { id: "batch", label: "Antrean Massal", shortLabel: "Batch", icon: Layers },
  { id: "gallery", label: "Galeri & Publish", shortLabel: "Galeri", icon: Film },
  { id: "settings", label: "Pengaturan API", shortLabel: "Settings", icon: Settings },
];

export default function Sidebar({
  activeTab,
  onSelectTab,
  mode,
  readyCount,
  processingCount,
  userEmail,
  onSignOut,
  channelName,
}) {
  return (
    <>
      {/* Desktop Studio Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-white/[0.08] bg-[#0C0F14] min-h-screen sticky top-0 h-screen">
        {/* Brand Header */}
        <div className="px-5 py-5 border-b border-white/[0.08]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#E53935] flex items-center justify-center shadow-lg shadow-red-950/50">
              <Youtube className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="text-[15px] font-bold tracking-tight text-white leading-tight">
                AutoTube Studio
              </div>
              <div className="text-[11px] font-medium text-[#8C95A6] tracking-wide uppercase mt-0.5">
                Creator Automation
              </div>
            </div>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Navigasi Utama">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                id={`nav-${item.id}`}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-[#1A202B] text-white border border-white/[0.09]"
                    : "text-[#9AA3B2] hover:text-white hover:bg-white/[0.04] border border-transparent"
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={`w-[18px] h-[18px] ${
                      isActive ? "text-[#E53935]" : "text-[#7A8496]"
                    }`}
                  />
                  <span>{item.label}</span>
                </span>
                {item.id === "gallery" && readyCount > 0 && (
                  <span className="font-mono text-[11px] px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400">
                    {readyCount}
                  </span>
                )}
                {item.id === "batch" && processingCount > 0 && (
                  <span className="font-mono text-[11px] px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-400">
                    {processingCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Runtime & Channel Footer */}
        <div className="p-4 border-t border-white/[0.08] space-y-3">
          <div className="rounded-lg bg-[#131720] border border-white/[0.06] p-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              {mode === "sheets" ? (
                <>
                  <Cloud className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Google Sheets Cloud</span>
                </>
              ) : mode === "cloud" ? (
                <>
                  <Cloud className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span>Supabase Cloud</span>
                </>
              ) : (
                <>
                  <HardDrive className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>Studio Lokal (FastAPI)</span>
                </>
              )}
            </div>
            <p className="text-[11px] text-[#8C95A6] mt-1 leading-relaxed">
              {mode === "sheets"
                ? "0 Supabase, 0 VPS, 0 Google Cloud • GitHub Actions."
                : mode === "cloud"
                ? "Render via GitHub Actions + Supabase Storage."
                : "Render via FFmpeg lokal + SQLite."}
            </p>
            {channelName && (
              <div className="mt-2 pt-2 border-t border-white/[0.06] text-[11px] text-[#CBD2DC] truncate">
                Channel: <span className="font-semibold text-white">{channelName}</span>
              </div>
            )}
          </div>

          {userEmail && (
            <div className="flex items-center justify-between gap-2 px-1">
              <span className="text-xs text-[#8C95A6] truncate" title={userEmail}>
                {userEmail}
              </span>
              <button
                type="button"
                onClick={onSignOut}
                className="p-1.5 rounded-md text-[#8C95A6] hover:text-white hover:bg-white/[0.06] transition-colors"
                title="Keluar"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 bg-[#0C0F14]/95 backdrop-blur border-b border-white/[0.08]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#E53935] flex items-center justify-center">
            <Youtube className="w-4 h-4 text-white" />
          </div>
          <div>
            <div className="text-sm font-bold text-white leading-tight">AutoTube Studio</div>
            <div className="text-[10px] text-[#8C95A6] font-mono">
              {mode === "sheets" ? "GOOGLE SHEETS CLOUD" : mode === "cloud" ? "SUPABASE CLOUD" : "LOCAL STUDIO"}
            </div>
          </div>
        </div>
        {processingCount > 0 && (
          <span className="font-mono text-[11px] px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-400">
            {processingCount} merender
          </span>
        )}
      </header>

      {/* Mobile Bottom Navigation */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#0C0F14]/95 backdrop-blur border-t border-white/[0.08] px-2 py-1.5"
        aria-label="Navigasi Mobile"
      >
        <div className="grid grid-cols-4 gap-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex flex-col items-center justify-center py-1.5 rounded-lg text-[11px] font-medium transition-colors ${
                  isActive ? "text-white bg-white/[0.06]" : "text-[#8C95A6]"
                }`}
              >
                <Icon className={`w-4 h-4 mb-0.5 ${isActive ? "text-[#E53935]" : ""}`} />
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
