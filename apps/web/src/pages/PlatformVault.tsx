import { Navigate, useSearchParams } from "react-router-dom";
import {
  normalizePlatformVaultSection,
  normalizeVaultInferenceSub,
  platformVaultHref,
  type PlatformVaultSection,
  type VaultInferenceSub,
} from "@/lib/navigation";

/** Legacy `/settings/vault` route. All vaults now live at `/vault`. */
export default function PlatformVault() {
  const [searchParams] = useSearchParams();
  const section: PlatformVaultSection = normalizePlatformVaultSection(
    searchParams.get("vault")
  );
  const sub: VaultInferenceSub = normalizeVaultInferenceSub(
    searchParams.get("sub")
  );
  const target =
    section === "inference" ? platformVaultHref(sub) : platformVaultHref(section);
  return <Navigate to={target} replace />;
}
