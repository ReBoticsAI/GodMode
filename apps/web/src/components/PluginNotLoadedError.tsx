import { AlertCircleIcon } from "lucide-react";
import { Page, PageHeader } from "@/components/PageHeader";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";
import { HOME_PATH } from "@/lib/navigation";

interface PluginNotLoadedErrorProps {
  pluginId?: string | null;
  error?: string | null;
}

export function PluginNotLoadedError({
  pluginId,
  error,
}: PluginNotLoadedErrorProps) {
  const title = pluginId ? `${pluginId} plugin` : "Plugin page";
  return (
    <Page>
      <PageHeader
        title={title}
        description="This page could not be displayed."
      />
      <Card>
        <CardHeader>
          <CardTitle>Plugin not available</CardTitle>
          <CardDescription>
            This plugin needs to update to the new UI before it can be displayed.
            {error ? ` (${error})` : ""}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Empty className="border border-dashed">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <AlertCircleIcon />
              </EmptyMedia>
              <EmptyTitle>Plugin not loaded</EmptyTitle>
              <EmptyDescription>
                The plugin bundle failed to load or has not been updated for
                this version of the UI. Contact the plugin author or rebuild
                the plugin with the current Bridge tooling.
              </EmptyDescription>
            </EmptyHeader>
            <Button variant="outline" render={<Link to={HOME_PATH} />}>
              Open directory tree
            </Button>
          </Empty>
        </CardContent>
      </Card>
    </Page>
  );
}