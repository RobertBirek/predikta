import { z } from 'zod';

/**
 * Współdzielone schematy walidacji (zod) z komunikatami po polsku.
 *
 * Reguły haseł odpowiadają wskazówce z `PasswordStrengthMeter`
 * (min. 8 znaków, mała i duża litera, cyfra, znak specjalny) i są używane tam,
 * gdzie ustawiane jest NOWE hasło (rejestracja, reset, zmiana). Logowanie
 * używa tylko `requiredString` — istniejące hasła mogą nie spełniać nowej polityki.
 */

export const emailSchema = z
  .string({ required_error: 'Adres e-mail jest wymagany' })
  .trim()
  .min(1, 'Adres e-mail jest wymagany')
  .email('Nieprawidłowy adres e-mail');

export const requiredString = (label = 'To pole') =>
  z.string({ required_error: `${label} jest wymagane` }).trim().min(1, `${label} jest wymagane`);

export const optionalString = z.string().trim().optional().or(z.literal(''));

/** Silne hasło — dla ustawiania nowego hasła. */
export const strongPasswordSchema = z
  .string({ required_error: 'Hasło jest wymagane' })
  .min(8, 'Hasło musi mieć co najmniej 8 znaków')
  .regex(/[a-z]/, 'Hasło musi zawierać małą literę')
  .regex(/[A-Z]/, 'Hasło musi zawierać dużą literę')
  .regex(/\d/, 'Hasło musi zawierać cyfrę')
  .regex(/[^A-Za-z0-9]/, 'Hasło musi zawierać znak specjalny');

/** Helper: dwa pola hasło + potwierdzenie, które muszą się zgadzać. */
export const passwordWithConfirm = z
  .object({
    password: strongPasswordSchema,
    confirmPassword: z.string().min(1, 'Potwierdź hasło'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Hasła nie są identyczne',
    path: ['confirmPassword'],
  });

export const urlSchema = z
  .string()
  .trim()
  .url('Nieprawidłowy adres URL');

/** Port sieciowy 1–65535 (np. SMTP). Akceptuje string z inputa lub number. */
export const portSchema = z
  .coerce.number({ invalid_type_error: 'Port musi być liczbą' })
  .int('Port musi być liczbą całkowitą')
  .min(1, 'Port musi być w zakresie 1–65535')
  .max(65535, 'Port musi być w zakresie 1–65535');
