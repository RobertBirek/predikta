import { Outlet } from "react-router-dom";
import { useAgeGate } from "./useAgeGate";
import AgeGate from "./AgeGate";
import ComplianceFooter from "./ComplianceFooter";

export default function DrawsRouteGuard() {
  const { open, confirm } = useAgeGate();

  return (
    <>
      <AgeGate open={open} onConfirm={confirm} />
      {!open ? (
        <>
          <Outlet />
          <ComplianceFooter />
        </>
      ) : null}
    </>
  );
}
