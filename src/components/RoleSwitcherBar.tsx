import React from "react";
import { useMaganiStore } from "../data/sharedStore";

export type DashboardRoleView = "clinic" | "supplier" | "supervisor";

interface RoleSwitcherBarProps {
  currentRole: DashboardRoleView;
  onSwitchRole: (role: DashboardRoleView) => void;
}

export const RoleSwitcherBar: React.FC<RoleSwitcherBarProps> = ({
  currentRole,
  onSwitchRole,
}) => {
  const { resetDemoData, syncing } = useMaganiStore();

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        flexWrap: "wrap",
        gap: "10px",
        padding: "8px 14px",
        marginBottom: "14px",
        borderRadius: "14px",
        background: "#FFFFFF",
        border: "1px solid #E5E4DF",
        fontSize: "0.78rem",
      }}
      aria-label="Shared dashboard role switcher"
    >
      <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
        <span style={{ color: "#5A6156", fontWeight: 600, marginRight: "4px" }}>
          Connected View:
        </span>
        {(
          [
            { id: "clinic", label: "Hospital / Clinic" },
            { id: "supplier", label: "Medical Supplier" },
            { id: "supervisor", label: "County / LGA Supervisor" },
          ] as { id: DashboardRoleView; label: string }[]
        ).map((item) => {
          const active = currentRole === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSwitchRole(item.id)}
              style={{
                padding: "5px 12px",
                borderRadius: "999px",
                border: active ? "1px solid #2C3A2B" : "1px solid #E5E4DF",
                background: active ? "#2C3A2B" : "#F7F6F2",
                color: active ? "#FFFFFF" : "#2C3A2B",
                fontWeight: 600,
                fontSize: "0.75rem",
                cursor: "pointer",
              }}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
        {syncing && (
          <span style={{ fontSize: "0.72rem", color: "#7C907A", fontWeight: 600 }}>
            Syncing…
          </span>
        )}
        <button
          type="button"
          onClick={resetDemoData}
          style={{
            padding: "5px 12px",
            borderRadius: "999px",
            border: "1px solid #E5E4DF",
            background: "#F7F6F2",
            color: "#5A6156",
            fontWeight: 600,
            fontSize: "0.74rem",
            cursor: "pointer",
          }}
          title="Clear shared localStorage state and reset"
        >
          Reset Demo Data
        </button>
      </div>
    </div>
  );
};
