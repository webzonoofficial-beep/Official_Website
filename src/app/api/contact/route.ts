import { NextResponse } from "next/server";
import nodemailer from "nodemailer";
import {
  buildInquiryEmailContent,
  contactPayloadSchema,
  formatSubmissionTimestamp,
} from "@/lib/contact-email";

const GENERIC_DELIVERY_ERROR = "Unable to submit your inquiry. Please try again later.";
const DEFAULT_RECEIVER_EMAIL = "webzono.official@gmail.com";

// In-memory rate limiting per IP (Note: resets across serverless cold starts)
const rateLimit = new Map<string, { count: number; timestamp: number }>();
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 3;

function getClientIp(req: Request): string {
  const forwardedFor = req.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const firstIp = forwardedFor.split(",")[0]?.trim();
    if (firstIp) return firstIp;
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  return realIp || "unknown";
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();

  if (rateLimit.size > 500) {
    rateLimit.forEach((entry, key) => {
      if (now - entry.timestamp >= RATE_LIMIT_WINDOW_MS) {
        rateLimit.delete(key);
      }
    });
  }

  const existing = rateLimit.get(ip);
  if (!existing || now - existing.timestamp >= RATE_LIMIT_WINDOW_MS) {
    rateLimit.set(ip, { count: 1, timestamp: now });
    return false;
  }

  if (existing.count >= MAX_REQUESTS_PER_WINDOW) {
    return true;
  }

  existing.count += 1;
  return false;
}

function isPlaceholderCredential(value: string | undefined): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  return /^<.*>$/.test(trimmed);
}

function createSmtpTransporter() {
  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpPortRaw = process.env.SMTP_PORT?.trim();
  const smtpUser = (process.env.SMTP_USER || process.env.EMAIL_USER)?.trim();
  const smtpPass = (process.env.SMTP_PASS || process.env.EMAIL_PASS)?.trim();

  if (isPlaceholderCredential(smtpUser) || isPlaceholderCredential(smtpPass)) {
    return null;
  }

  const parsedPort = smtpPortRaw ? Number(smtpPortRaw) : 587;
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 587;
  const secure = process.env.SMTP_SECURE
    ? process.env.SMTP_SECURE.trim().toLowerCase() === "true"
    : port === 465;

  const timeouts = {
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  };

  if (smtpHost) {
    return {
      smtpUser: smtpUser!,
      transporter: nodemailer.createTransport({
        host: smtpHost,
        port,
        secure,
        auth: {
          user: smtpUser!,
          pass: smtpPass!,
        },
        ...timeouts,
      }),
    };
  }

  return {
    smtpUser: smtpUser!,
    transporter: nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: smtpUser!,
        pass: smtpPass!,
      },
      ...timeouts,
    }),
  };
}

export async function POST(req: Request) {
  try {
    const clientIp = getClientIp(req);
    if (isRateLimited(clientIp)) {
      return NextResponse.json(
        { error: "Too many requests. Please try again later." },
        { status: 429 }
      );
    }

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid request payload." },
        { status: 400 }
      );
    }

    const parsed = contactPayloadSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Please check all required fields." },
        { status: 400 }
      );
    }

    const validatedData = parsed.data;

    // Reject automated bot submissions that populate the hidden honeypot field
    if (validatedData.website && validatedData.website.length > 0) {
      return NextResponse.json(
        { error: "Invalid form submission." },
        { status: 400 }
      );
    }

    const smtpConfig = createSmtpTransporter();
    if (!smtpConfig) {
      console.error("Contact API error: SMTP credentials are missing or unconfigured.");
      return NextResponse.json(
        { error: GENERIC_DELIVERY_ERROR },
        { status: 503 }
      );
    }

    const receiverEmail =
      process.env.INQUIRY_RECEIVER_EMAIL?.trim() || DEFAULT_RECEIVER_EMAIL;

    const submittedAt = formatSubmissionTimestamp(new Date());
    const { subject, html, text } = buildInquiryEmailContent(validatedData, submittedAt);

    let adminInfo;
    try {
      adminInfo = await smtpConfig.transporter.sendMail({
        from: `"WEBZONO Inquiries" <${smtpConfig.smtpUser}>`,
        to: receiverEmail,
        replyTo: validatedData.email,
        subject,
        html,
        text,
      });
    } catch (adminError) {
      console.error("Contact API SMTP delivery error:", adminError);
      return NextResponse.json(
        { error: GENERIC_DELIVERY_ERROR },
        { status: 502 }
      );
    }

    const acceptedRecipients = Array.isArray(adminInfo.accepted)
      ? adminInfo.accepted.map((addr) => String(addr).toLowerCase())
      : [];

    if (
      acceptedRecipients.length === 0 ||
      !acceptedRecipients.includes(receiverEmail.toLowerCase())
    ) {
      console.error("Contact API SMTP delivery not confirmed by mail provider.");
      return NextResponse.json(
        { error: GENERIC_DELIVERY_ERROR },
        { status: 502 }
      );
    }

    // Non-blocking auto-reply to customer after primary inquiry delivery succeeds
    try {
      await smtpConfig.transporter.sendMail({
        from: `"WEBZONO Team" <${smtpConfig.smtpUser}>`,
        to: validatedData.email,
        subject: "Thank you for contacting WEBZONO",
        text: `Hi ${validatedData.name},\n\nThank you for contacting WEBZONO.\n\nWe have received your project inquiry successfully.\n\nOur team will review your requirements and contact you shortly.\n\nRegards,\nWEBZONO Team`,
      });
    } catch (clientError) {
      console.error("Contact API client auto-reply warning:", clientError);
    }

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error) {
    console.error("Contact API unexpected error:", error);
    return NextResponse.json(
      { error: GENERIC_DELIVERY_ERROR },
      { status: 500 }
    );
  }
}
