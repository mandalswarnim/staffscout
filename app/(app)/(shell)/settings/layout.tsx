import SettingsTabs from "@/components/app/settings-tabs.tsx";

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-5">
      <SettingsTabs />
      {children}
    </div>
  );
}
