import type { GodModeWebPluginRegister } from "@godmode/plugin-api";
import { useNavigate } from "react-router-dom";
import {
  Button,
  Page,
  PageHeader,
  Surface,
  SurfaceBody,
  SurfaceFooter,
} from "@godmode/web-host";

function WelcomePage() {
  const navigate = useNavigate();
  return (
    <Page>
      <PageHeader
        title="__PLUGIN_NAME__"
        description="Core Records path: list/edit via host record-list. Not for plugin-owned business SQLite."
      />
      <Surface>
        <SurfaceBody className="flex flex-col gap-2 pt-4">
          <p className="text-sm text-muted-foreground">
            This plugin uses workspace ObjectTypes and the host record list, so CRUD
            stays in the shared Records UI.
          </p>
        </SurfaceBody>
        <SurfaceFooter>
          <Button type="button" onClick={() => navigate("/__PLUGIN_ID__-list")}>
            Open items
          </Button>
        </SurfaceFooter>
      </Surface>
    </Page>
  );
}

export const registerWeb: GodModeWebPluginRegister = (api) => {
  api.pageKinds.register([{ kind: "__PLUGIN_ID__-welcome", component: WelcomePage }]);
};
