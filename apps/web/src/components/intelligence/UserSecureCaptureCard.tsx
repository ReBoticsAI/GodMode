import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { SecureCaptureCard } from "@/lib/guide-next-choice";
import { submitSecureDestination } from "@/lib/secure-capture-submit";
import {
  browserSessionSetMode,
  computerSessionSetMode,
} from "@/api";

const BLOCKER_TITLE: Record<SecureCaptureCard["blockerKind"], string> = {
  captcha: "Complete the CAPTCHA",
  email_verify: "Verify your email",
  otp: "Enter the one-time code",
  login: "Finish sign-in",
  api_key_paste: "Save API key securely",
  other: "Action needed",
};

export function UserSecureCaptureCard({
  card,
  disabled,
  agentId,
  onChoice,
  onDismiss,
}: {
  card: SecureCaptureCard;
  disabled?: boolean;
  agentId?: string | null;
  /** Non-secret choice id + label (safe for chat follow-up). */
  onChoice: (choice: { id: string; label: string; statusNote?: string }) => void;
  onDismiss: () => void;
}) {
  const [values, setValues] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const f of card.fields) init[f.id] = "";
    return init;
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);

  const openStage = () => {
    if (typeof window === "undefined") return;
    if (card.surface === "computer") {
      window.dispatchEvent(
        new CustomEvent("godmode:open-computer-canvas", { detail: {} })
      );
      return;
    }
    window.dispatchEvent(
      new CustomEvent("godmode:open-browser-canvas", { detail: {} })
    );
    if (card.sessionId) {
      window.dispatchEvent(
        new CustomEvent("godmode:open-browser", {
          detail: { sessionId: card.sessionId },
        })
      );
    }
  };

  const resumeSession = async () => {
    if (!card.sessionId || !card.surface) return;
    if (card.surface === "browser") {
      await browserSessionSetMode(card.sessionId, "agent");
    } else {
      await computerSessionSetMode(card.sessionId, "agent");
    }
  };

  const clearFieldState = () => {
    const cleared: Record<string, string> = {};
    for (const f of card.fields) cleared[f.id] = "";
    setValues(cleared);
  };

  const saveFields = async (): Promise<string | null> => {
    if (card.fields.length === 0) return null;
    const notes: string[] = [];
    for (const field of card.fields) {
      const raw = values[field.id] ?? "";
      if (!raw.trim()) {
        throw new Error(`Fill ${field.label} before saving.`);
      }
      const result = await submitSecureDestination(field.destination, raw, {
        agentId,
      });
      if (!result.ok) {
        throw new Error(result.error ?? `Failed to save ${field.label}`);
      }
      notes.push(
        result.masked
          ? `${result.label} connected (${result.masked})`
          : `${result.label} saved`
      );
    }
    clearFieldState();
    return notes.join(". ");
  };

  const handleSaveAndContinue = async () => {
    setBusy(true);
    setError(null);
    try {
      const note = await saveFields();
      setSavedNote(note);
      await resumeSession();
      onDismiss();
      onChoice({
        id: "secure_saved",
        label: note
          ? `Vault updated: ${note}. Continue.`
          : "Secure values saved. Continue.",
        statusNote: note ?? undefined,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  const handleChoice = async (choice: { id: string; label: string }) => {
    setBusy(true);
    setError(null);
    try {
      if (card.fields.length > 0 && choice.id === "secure_saved") {
        await handleSaveAndContinue();
        return;
      }
      await resumeSession();
      onDismiss();
      onChoice(choice);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not continue");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card size="sm" className="my-2">
      <CardHeader>
        <CardTitle>{BLOCKER_TITLE[card.blockerKind]}</CardTitle>
        <CardDescription>{card.reason}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-3">
          {card.fields.length > 0 ? (
            <FieldGroup>
              {card.fields.map((field) => (
                <Field key={field.id}>
                  <FieldLabel htmlFor={`secure-${field.id}`}>
                    {field.label}
                  </FieldLabel>
                  <Input
                    id={`secure-${field.id}`}
                    type={
                      field.inputType === "otp" || field.inputType === "text"
                        ? "text"
                        : "password"
                    }
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder={field.placeholder}
                    value={values[field.id] ?? ""}
                    disabled={disabled || busy}
                    onChange={(e) =>
                      setValues((prev) => ({
                        ...prev,
                        [field.id]: e.target.value,
                      }))
                    }
                  />
                </Field>
              ))}
            </FieldGroup>
          ) : (
            <p className="text-sm text-muted-foreground">
              Finish this step in the{" "}
              {card.surface === "computer" ? "Computer" : "Browser"} stage, then
              continue. Secrets stay out of chat.
            </p>
          )}
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          {savedNote ? (
            <p className="text-sm text-muted-foreground">{savedNote}</p>
          ) : null}
        </div>
      </CardContent>
      <CardFooter className="flex-wrap gap-2">
        {card.surface ? (
          <Button
            type="button"
            variant="outline"
            disabled={disabled || busy}
            onClick={openStage}
          >
            Open {card.surface === "computer" ? "Computer" : "Browser"}
          </Button>
        ) : null}
        {card.fields.length > 0 ? (
          <Button
            type="button"
            disabled={disabled || busy}
            onClick={() => void handleSaveAndContinue()}
          >
            Save securely and continue
          </Button>
        ) : null}
        {card.choices.map((choice) => (
          <Button
            key={choice.id}
            type="button"
            variant={card.fields.length > 0 ? "outline" : "default"}
            disabled={disabled || busy}
            onClick={() => void handleChoice(choice)}
          >
            {choice.label}
          </Button>
        ))}
      </CardFooter>
    </Card>
  );
}
