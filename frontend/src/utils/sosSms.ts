export function buildSosMessage(
  name: string,
  latitude?: number,
  longitude?: number
): string {
  const location =
    typeof latitude === "number" &&
    typeof longitude === "number"
      ? `https://maps.google.com/?q=${latitude},${longitude}`
      : "Location unavailable";

  return `NAVIS AI EMERGENCY ALERT!

${name} has activated SOS and needs immediate assistance.

Last known location:
${location}

Please contact them immediately.`;
}

export function openSmsComposer(
  phone: string,
  message: string
): void {
  const cleanPhone = phone.replace(/[^\d+]/g, "");

  if (!cleanPhone) {
    throw new Error("Enter a valid emergency contact number.");
  }

  window.location.href =
    `sms:${cleanPhone}?body=${encodeURIComponent(message)}`;
}
