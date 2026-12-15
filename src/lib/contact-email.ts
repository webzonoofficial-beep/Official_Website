import { z } from "zod";

export const PROJECT_TYPES = [
  "Business Website",
  "Portfolio Website",
  "E-Commerce",
  "Web Application",
  "Android App",
  "iOS App",
  "ERP",
  "CRM",
  "AI Solution",
  "Digital Marketing",
  "Cloud Solution",
] as const;

export const BUDGET_RANGES = [
  "₹15K – ₹30K",
  "₹30K – ₹75K",
  "₹75K – ₹2L",
  "₹2L+",
  "Custom Enterprise",
] as const;

/**
 * Strips ASCII control characters (and optionally newlines) to prevent
 * SMTP header injection and malformed text in single-line fields.
 */
export function sanitizeSingleLine(value: string): string {
  return value.replace(/[\r\n\t\0-\x1F\x7F]+/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Strips dangerous control characters while preserving intentional line breaks
 * in multi-line descriptions.
 */
export function sanitizeMultiLine(value: string): string {
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[\0-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
    .trim();
}

/**
 * Escapes HTML special characters to safely embed untrusted user inputs
 * inside HTML emails without XSS or markup injection.
 */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export const contactPayloadSchema = z.object({
  name: z
    .string()
    .transform(sanitizeSingleLine)
    .pipe(z.string().min(2, "Full name must be at least 2 characters.").max(50, "Full name must be 50 characters or less.")),
  company: z
    .string()
    .optional()
    .default("")
    .transform((val) => sanitizeSingleLine(val))
    .pipe(z.string().max(50, "Company name must be 50 characters or less.")),
  email: z
    .string()
    .transform(sanitizeSingleLine)
    .pipe(z.string().email("Please enter a valid business email address.").max(80, "Email must be 80 characters or less.")),
  phone: z
    .string()
    .transform(sanitizeSingleLine)
    .pipe(
      z
        .string()
        .min(5, "Please enter a valid phone number.")
        .max(20, "Phone number must be 20 characters or less.")
        .regex(/^[+\d\s().-]{5,20}$/, "Phone number contains invalid characters.")
        .refine((val) => (val.match(/\d/g) || []).length >= 5, "Please enter a valid phone number.")
    ),
  projectType: z
    .string()
    .transform(sanitizeSingleLine)
    .pipe(z.enum(PROJECT_TYPES, { errorMap: () => ({ message: "Please select a valid project type." }) })),
  budget: z
    .string()
    .transform(sanitizeSingleLine)
    .pipe(z.enum(BUDGET_RANGES, { errorMap: () => ({ message: "Please select a valid budget range." }) })),
  description: z
    .string()
    .transform(sanitizeMultiLine)
    .pipe(
      z
        .string()
        .min(20, "Project description must be at least 20 characters.")
        .max(500, "Project description must be 500 characters or less.")
    ),
  // Honeypot field for automated bot filtering (must remain empty)
  website: z.string().optional().default(""),
});

export type SanitizedContactPayload = z.infer<typeof contactPayloadSchema>;

export const INQUIRY_EMAIL_SUBJECT = "New Website Inquiry – WebZono";

export function formatSubmissionTimestamp(date: Date = new Date()): string {
  return date.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "medium",
    hour12: true,
  }) + " IST";
}

export function buildInquiryEmailContent(
  data: SanitizedContactPayload,
  submittedAt: string
): { subject: string; html: string; text: string } {
  const safeName = escapeHtml(data.name);
  const safeCompany = escapeHtml(data.company || "Not provided");
  const safeEmail = escapeHtml(data.email);
  const safePhone = escapeHtml(data.phone);
  const safeProjectType = escapeHtml(data.projectType);
  const safeBudget = escapeHtml(data.budget);
  const safeDescription = escapeHtml(data.description).replace(/\n/g, "<br />");
  const safeSubmittedAt = escapeHtml(submittedAt);

  const html = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${INQUIRY_EMAIL_SUBJECT}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f4f6f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f4f6f9;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;width:100%;background-color:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e5e7eb;box-shadow:0 4px 12px rgba(0,0,0,0.05);">
            <tr>
              <td style="background-color:#04060a;padding:28px 32px;border-bottom:1px solid #1f2937;">
                <p style="margin:0 0 6px 0;font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#9ca3af;font-weight:600;">WEBZONO Website</p>
                <h1 style="margin:0;font-size:22px;line-height:1.3;color:#ffffff;font-weight:600;">New Website Inquiry</h1>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 32px;">
                <p style="margin:0 0 20px 0;font-size:14px;line-height:1.6;color:#4b5563;">
                  A new project inquiry was submitted through the WebZono contact form. Review the customer details below or reply directly to respond to the client.
                </p>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;">
                  <tr>
                    <td style="width:180px;padding:12px 16px;background-color:#f9fafb;border-bottom:1px solid #e5e7eb;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#6b7280;">Customer Full Name</td>
                    <td style="padding:12px 16px;border-bottom:1px solid #e5e7eb;font-size:14px;color:#111827;font-weight:500;">${safeName}</td>
                  </tr>
                  <tr>
                    <td style="width:180px;padding:12px 16px;background-color:#f9fafb;border-bottom:1px solid #e5e7eb;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#6b7280;">Company Name</td>
                    <td style="padding:12px 16px;border-bottom:1px solid #e5e7eb;font-size:14px;color:#111827;">${safeCompany}</td>
                  </tr>
                  <tr>
                    <td style="width:180px;padding:12px 16px;background-color:#f9fafb;border-bottom:1px solid #e5e7eb;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#6b7280;">Business Email</td>
                    <td style="padding:12px 16px;border-bottom:1px solid #e5e7eb;font-size:14px;color:#111827;">
                      <a href="mailto:${safeEmail}" style="color:#2563eb;text-decoration:none;">${safeEmail}</a>
                    </td>
                  </tr>
                  <tr>
                    <td style="width:180px;padding:12px 16px;background-color:#f9fafb;border-bottom:1px solid #e5e7eb;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#6b7280;">Phone Number</td>
                    <td style="padding:12px 16px;border-bottom:1px solid #e5e7eb;font-size:14px;color:#111827;">${safePhone}</td>
                  </tr>
                  <tr>
                    <td style="width:180px;padding:12px 16px;background-color:#f9fafb;border-bottom:1px solid #e5e7eb;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#6b7280;">Project Type</td>
                    <td style="padding:12px 16px;border-bottom:1px solid #e5e7eb;font-size:14px;color:#111827;font-weight:500;">${safeProjectType}</td>
                  </tr>
                  <tr>
                    <td style="width:180px;padding:12px 16px;background-color:#f9fafb;border-bottom:1px solid #e5e7eb;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#6b7280;">Budget Range</td>
                    <td style="padding:12px 16px;border-bottom:1px solid #e5e7eb;font-size:14px;color:#111827;font-weight:500;">${safeBudget}</td>
                  </tr>
                  <tr>
                    <td style="width:180px;padding:12px 16px;background-color:#f9fafb;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#6b7280;">Submission Date &amp; Time</td>
                    <td style="padding:12px 16px;font-size:14px;color:#111827;">${safeSubmittedAt}</td>
                  </tr>
                </table>

                <div style="margin-top:24px;padding:18px 20px;background-color:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;">
                  <p style="margin:0 0 8px 0;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#6b7280;">Project Description</p>
                  <p style="margin:0;font-size:14px;line-height:1.65;color:#111827;">${safeDescription}</p>
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 32px;background-color:#f9fafb;border-top:1px solid #e5e7eb;font-size:12px;color:#6b7280;">
                Sent from <strong>www.webzono.com</strong> contact form. Reply directly to respond to ${safeName}.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    INQUIRY_EMAIL_SUBJECT,
    "========================================",
    `Customer Full Name: ${data.name}`,
    `Company Name: ${data.company || "Not provided"}`,
    `Business Email: ${data.email}`,
    `Phone Number: ${data.phone}`,
    `Project Type: ${data.projectType}`,
    `Budget Range: ${data.budget}`,
    `Submission Date & Time: ${submittedAt}`,
    "",
    "Project Description:",
    data.description,
  ].join("\n");

  return { subject: INQUIRY_EMAIL_SUBJECT, html, text };
}
