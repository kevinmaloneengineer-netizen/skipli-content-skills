import { NavLink } from "react-router-dom";
import { CONTENT } from "../lib/routes.js";
import { TABS, tab } from "./ui.ts";

/** Settings sections: account, usage (moved from the old dashboard), credit. */
export default function SettingsTabs() {
  const tabClass = ({ isActive }: { isActive: boolean }) => tab(isActive);
  return (
    <nav className={TABS} data-tabs="" aria-label="Cài đặt">
      <NavLink end to={`${CONTENT}/settings/account`} className={tabClass}>Tài khoản</NavLink>
      <NavLink to={`${CONTENT}/settings/usage`} className={tabClass}>Mức sử dụng</NavLink>
      <NavLink to={`${CONTENT}/settings/billing`} className={tabClass}>Credit</NavLink>
    </nav>
  );
}
