import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ContactFormSection from "@/features/landing/sections/ContactFormSection";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

afterEach(() => {
  vi.unstubAllGlobals();
});

it("formularz kontaktu zachowuje treść po błędzie, a po ponowieniu ogłasza sukces", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json({ error: "diagnostics" }, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ ok: true })),
  );
  render(<ContactFormSection content={{}} />);
  const message = screen.getByLabelText("Wiadomość");
  fireEvent.change(screen.getByLabelText("Imię i nazwisko"), { target: { value: "Anna" } });
  fireEvent.change(screen.getByLabelText("Adres e-mail"), { target: { value: "kontakt@example.invalid" } });
  fireEvent.change(message, { target: { value: "Proszę o kontakt" } });
  const submit = screen.getByRole("button", { name: /wyślij/i });
  fireEvent.click(submit);
  expect(await screen.findByRole("alert")).not.toHaveTextContent("diagnostics");
  expect(message).toHaveValue("Proszę o kontakt");
  fireEvent.click(submit);
  expect(await screen.findByRole("status")).toHaveTextContent(/dziękujemy/i);
});
