const nodeMailer = require("nodemailer");

const getClientUrl = () => {
  const configured = process.env.CLIENT_URL
    || (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : "http://localhost:3000");
  return configured.replace(/\/+$/, "");
};

let cachedTransporter = null;
let cachedCredKey = "";

const getSmtpTransporter = () => {
  const user = process.env.EMAIL_USER;
  const pass = process.env.EMAIL_PASS;
  if (!user || !pass) return null;
  const credKey = `${user}:${pass}`;
  if (!cachedTransporter || cachedCredKey !== credKey) {
    cachedCredKey = credKey;
    cachedTransporter = nodeMailer.createTransport({
      service: "gmail",
      auth: { user, pass },
      connectionTimeout: 6000,
      greetingTimeout: 6000,
      socketTimeout: 8000,
    });
  }
  return cachedTransporter;
};

/**
 * Dispatches an email over HTTPS API (Brevo / Resend - works on Railway Free Plan)
 * or falls back to Gmail SMTP with strict timeouts so requests never hang.
 */
const deliverEmail = async ({ to, subject, html, label }) => {
  const senderEmail = process.env.EMAIL_USER || "taskproai00@gmail.com";

  if (process.env.BREVO_API_KEY) {
    try {
      const resp = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "accept": "application/json",
          "content-type": "application/json",
          "api-key": process.env.BREVO_API_KEY,
        },
        body: JSON.stringify({
          sender: { name: "TaskPrio AI", email: senderEmail },
          to: [{ email: to }],
          subject,
          htmlContent: html,
        }),
        signal: AbortSignal.timeout(7000),
      });
      if (resp.ok) {
        console.log(`[EmailService] ${label} delivered via Brevo HTTPS to ${to}`);
        return { delivered: true, provider: "brevo" };
      }
      const errText = await resp.text().catch(() => resp.statusText);
      console.error(`[EmailService] Brevo error (${resp.status}):`, errText);
      return { delivered: false, reason: `Brevo error ${resp.status}` };
    } catch (err) {
      console.error(`[EmailService] Brevo request failed:`, err.message);
      return { delivered: false, reason: err.message };
    }
  }

  if (process.env.RESEND_API_KEY) {
    try {
      const fromAddr = process.env.RESEND_FROM || "TaskPrio AI <onboarding@resend.dev>";
      const resp = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "authorization": `Bearer ${process.env.RESEND_API_KEY}`,
        },
        body: JSON.stringify({
          from: fromAddr,
          to: [to],
          subject,
          html,
        }),
        signal: AbortSignal.timeout(7000),
      });
      if (resp.ok) {
        console.log(`[EmailService] ${label} delivered via Resend HTTPS to ${to}`);
        return { delivered: true, provider: "resend" };
      }
      const errText = await resp.text().catch(() => resp.statusText);
      console.error(`[EmailService] Resend error (${resp.status}):`, errText);
      return { delivered: false, reason: `Resend error ${resp.status}` };
    } catch (err) {
      console.error(`[EmailService] Resend request failed:`, err.message);
      return { delivered: false, reason: err.message };
    }
  }

  const transporter = getSmtpTransporter();
  if (!transporter) {
    return { delivered: false, reason: "no_credentials" };
  }

  try {
    await transporter.sendMail({
      from: `"TaskPrio AI" <${process.env.EMAIL_USER}>`,
      to,
      subject,
      html,
    });
    console.log(`[EmailService] ${label} delivered via SMTP to ${to}`);
    return { delivered: true, provider: "smtp" };
  } catch (err) {
    console.error(`[EmailService] ${label} SMTP error:`, err.message);
    return { delivered: false, reason: err.message };
  }
};

// Added to a workspace team notification
const sendTeamAddEmail = async (memberEmail, memberName, managerName) => {
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #0b0f19; color: #f8fafc; padding: 32px; border-radius: 12px; border: 1px solid #1e293b;">
      <div style="font-size: 20px; font-weight: 700; color: #3b82f6; letter-spacing: -0.02em; margin-bottom: 24px;">TaskPrio AI</div>
      <h2 style="font-size: 18px; color: #f8fafc; margin-top: 0;">Welcome to the team, ${memberName}!</h2>
      <p style="color: #94a3b8; line-height: 1.6;">You have been assigned to <strong style="color: #60a5fa;">${managerName}</strong>'s workspace on TaskPrio.</p>
      <p style="color: #94a3b8; line-height: 1.6;">You will now receive milestone assignments, deliverable updates, and automated notifications.</p>
      <a href="${getClientUrl()}"
         style="display: inline-block; background: #2563eb; color: #ffffff; padding: 10px 20px; border-radius: 6px; text-decoration: none; font-weight: 600; margin-top: 16px;">
        Open Workspace Dashboard
      </a>
      <p style="color: #64748b; margin-top: 32px; font-size: 11px; border-top: 1px solid #1e293b; padding-top: 16px;">TaskPrio AI - Academic Task Prioritization & Collaboration Platform</p>
    </div>
  `;
  return deliverEmail({
    to: memberEmail,
    subject: "Workspace Notification: Added to Team",
    html,
    label: "Team add email",
  });
};

// Task assignment notification
const sendTaskAssignEmail = async (memberEmail, memberName, taskTitle, deadline, managerName) => {
  const deadlineStr = new Date(deadline).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #0b0f19; color: #f8fafc; padding: 32px; border-radius: 12px; border: 1px solid #1e293b;">
      <div style="font-size: 20px; font-weight: 700; color: #3b82f6; letter-spacing: -0.02em; margin-bottom: 24px;">TaskPrio AI</div>
      <h2 style="font-size: 18px; color: #f8fafc; margin-top: 0;">New Milestone Assigned</h2>
      <p style="color: #94a3b8; line-height: 1.6;">Hello <strong>${memberName}</strong>,</p>
      <p style="color: #94a3b8; line-height: 1.6;">You have been assigned a new task by <strong style="color: #60a5fa;">${managerName}</strong>.</p>
      <div style="background: #111827; border-left: 4px solid #2563eb; padding: 16px; border-radius: 6px; margin: 20px 0; border: 1px solid #1e293b;">
        <h3 style="margin: 0 0 8px 0; color: #f8fafc; font-size: 15px;">${taskTitle}</h3>
        <p style="margin: 0; color: #94a3b8; font-size: 13px;">Target Deadline: <strong style="color: #38bdf8;">${deadlineStr}</strong></p>
      </div>
      <a href="${getClientUrl()}"
         style="display: inline-block; background: #2563eb; color: #ffffff; padding: 10px 20px; border-radius: 6px; text-decoration: none; font-weight: 600; margin-top: 12px;">
        View Task Details
      </a>
      <p style="color: #64748b; margin-top: 32px; font-size: 11px; border-top: 1px solid #1e293b; padding-top: 16px;">TaskPrio AI - Academic Task Prioritization & Collaboration Platform</p>
    </div>
  `;
  const res = await deliverEmail({
    to: memberEmail,
    subject: `New Milestone Assigned: ${taskTitle}`,
    html,
    label: "Task assign email",
  });
  if (!res.delivered) {
    console.log(`[EmailService] Simulated task assign email to ${memberEmail} (no credentials set)`);
  }
  return res;
};

// Deadline reminder notification
const sendDeadlineReminderEmail = async (memberEmail, memberName, taskTitle, deadline) => {
  const deadlineStr = new Date(deadline).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #0b0f19; color: #f8fafc; padding: 32px; border-radius: 12px; border: 1px solid #1e293b;">
      <div style="font-size: 20px; font-weight: 700; color: #3b82f6; letter-spacing: -0.02em; margin-bottom: 24px;">TaskPrio AI</div>
      <h2 style="font-size: 18px; color: #f87171; margin-top: 0;">Urgent Deadline Reminder</h2>
      <p style="color: #94a3b8; line-height: 1.6;">Hello <strong>${memberName}</strong>,</p>
      <p style="color: #94a3b8; line-height: 1.6;">Your assigned milestone is approaching its submission deadline within 24 hours:</p>
      <div style="background: #1e131d; border-left: 4px solid #ef4444; padding: 16px; border-radius: 6px; margin: 20px 0; border: 1px solid rgba(239, 68, 68, 0.2);">
        <h3 style="color: #fca5a5; margin: 0 0 8px 0; font-size: 15px;">${taskTitle}</h3>
        <p style="margin: 0; color: #fda4af; font-size: 13px;">Target Deadline: <strong>${deadlineStr}</strong></p>
      </div>
      <p style="color: #94a3b8; line-height: 1.6;">Please upload your deliverables and finalize subtasks before the scheduled review.</p>
      <a href="${getClientUrl()}"
         style="display: inline-block; background: #ef4444; color: #ffffff; padding: 10px 20px; border-radius: 6px; text-decoration: none; font-weight: 600; margin-top: 12px;">
        Open Task & Submit
      </a>
      <p style="color: #64748b; margin-top: 32px; font-size: 11px; border-top: 1px solid #1e293b; padding-top: 16px;">TaskPrio AI - Academic Task Prioritization & Collaboration Platform</p>
    </div>
  `;
  return deliverEmail({
    to: memberEmail,
    subject: `Upcoming Deadline: "${taskTitle}"`,
    html,
    label: "Deadline reminder",
  });
};

// Password reset OTP / recovery code dispatch
const sendPasswordResetEmail = async (memberEmail, memberName, resetCode) => {
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #101010; color: #F5F0E8; padding: 32px; border-radius: 12px; border: 1px solid #30302E;">
      <div style="font-size: 18px; font-weight: 700; color: #D4B98C; margin-bottom: 20px;">TaskPrio AI</div>
      <h2 style="font-size: 18px; color: #F5F0E8; margin-top: 0;">Password Reset Request</h2>
      <p style="color: #B4AFA6; line-height: 1.6;">Hello <strong>${memberName}</strong>, use the recovery code below within 15 minutes to reset your workspace password:</p>
      <div style="background: #1A1A1A; border: 1px solid #D4B98C; padding: 16px; border-radius: 8px; text-align: center; font-size: 24px; font-weight: 700; letter-spacing: 0.18em; color: #D4B98C; margin: 20px 0;">
        ${resetCode}
      </div>
      <p style="color: #827E77; font-size: 12px;">If you did not request this reset, you can safely ignore this email.</p>
    </div>
  `;
  const res = await deliverEmail({
    to: memberEmail,
    subject: "TaskPrio AI - Password Recovery Code",
    html,
    label: "Password reset",
  });
  if (!res.delivered) {
    console.log(`[EmailService] Password reset code for ${memberEmail}: ${resetCode} (no SMTP credentials set)`);
  }
  return res;
};

// Registration email verification OTP dispatch
const sendRegisterOtpEmail = async (memberEmail, memberName, otpCode) => {
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #101010; color: #F5F0E8; padding: 32px; border-radius: 12px; border: 1px solid #30302E;">
      <div style="font-size: 18px; font-weight: 700; color: #D4B98C; margin-bottom: 20px;">TaskPrio AI</div>
      <h2 style="font-size: 18px; color: #F5F0E8; margin-top: 0;">Verify Your Email Address</h2>
      <p style="color: #B4AFA6; line-height: 1.6;">Hello <strong>${memberName || "Workspace User"}</strong>, enter the 6-digit verification code below within 10 minutes to complete your TaskPrio registration:</p>
      <div style="background: #1A1A1A; border: 1px solid #D4B98C; padding: 16px; border-radius: 8px; text-align: center; font-size: 24px; font-weight: 700; letter-spacing: 0.2em; color: #D4B98C; margin: 20px 0;">
        ${otpCode}
      </div>
      <p style="color: #827E77; font-size: 12px;">If you did not request account creation, you can safely ignore this email.</p>
    </div>
  `;
  const res = await deliverEmail({
    to: memberEmail,
    subject: "TaskPrio AI - Email Verification Code",
    html,
    label: "Registration OTP",
  });
  if (!res.delivered) {
    console.log(`[EmailService] Registration OTP for ${memberEmail}: ${otpCode} (no SMTP credentials set)`);
  }
  return res;
};

module.exports = {
  sendTeamAddEmail,
  sendTaskAssignEmail,
  sendDeadlineReminderEmail,
  sendPasswordResetEmail,
  sendRegisterOtpEmail,
};
