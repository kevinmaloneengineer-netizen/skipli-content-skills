import { NavLink } from "react-router-dom";
import { CONTENT } from "../lib/routes.js";

/** Settings sections: account, usage (moved from the old dashboard), credit. */
export default function SettingsTabs() {
  const tab = ({ isActive }: { isActive?: any; }) => (isActive ? "vx-tab on" : "vx-tab");
  return (
    <nav className="vx-tabs" aria-label="Cài đặt">
      <NavLink end to={`${CONTENT}/settings`} className={tab}>Tài khoản</NavLink>
      <NavLink to={`${CONTENT}/settings/usage`} className={tab}>Mức sử dụng</NavLink>
      <NavLink to={`${CONTENT}/settings/billing`} className={tab}>Credit</NavLink>
    </nav>
  );
}
