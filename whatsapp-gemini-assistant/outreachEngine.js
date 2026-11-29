// SOLODEVELOPER AI BUSINESS AGENT - OUTREACH & LEAD GENERATION ENGINE
// Based on Alex Hormozi's Lead Magnet & Cold Outreach Framework:
// "It took me 5 years to solve [pain]. After 100+ trials I built [lead magnet] that helps [audience] achieve [outcome]. Mind if I share it?"
// Transforms cold target lists into qualified conversations and fills the CRM pipeline automatically.

const { detectIndustry } = require('./industryKnowledgeBase');

const INDUSTRY_LEAD_MAGNETS = {
  construction: {
    leadMagnet: "Free 5-Minute Builder AI Site & Workflow Automation Audit",
    painPoint: "managing construction bills, labor attendance, site pictures, site stocks, and machines manually across calls and notebooks",
    dreamOutcome: "manage construction bills, attendance, site pictures, site stocks, machines handling, and 24/7 client inquiries — all done by AI inside WhatsApp",
    targetAudience: "construction firms and builders",
    revenueImpact: "Eliminating missed material/bill leakage and 1 missed villa inquiry per month saves Lakhs in revenue & site overhead.",
    auditDeliverable: "1. Construction Bills & Tally/Sheets Sync via WhatsApp\n2. Daily Labor Attendance, Site Stocks & Machines Handling AI\n3. Site Pictures Vault (Upload & Instant Retrieval) + 24/7 Client Qualifier"
  },
  interiorDesign: {
    leadMagnet: "Premium Interior Client Qualification Blueprint",
    painPoint: "wasting hours answering casual Instagram messages instead of closing ₹5L–₹15L luxury turnkey villa projects",
    dreamOutcome: "automatically filter low-budget tire-kickers and book high-ticket 3D design consultations",
    targetAudience: "luxury interior design studios",
    revenueImpact: "Filtering 15+ low-ticket queries saves 10 hours weekly and recovers 2-3 premium villa clients.",
    auditDeliverable: "1. Instagram Direct-to-WhatsApp Portfolio Filter\n2. Luxury Villa Budget Pre-Qualifier\n3. Automated 3D Concept Booking Sequence"
  },
  clinicHealthcare: {
    leadMagnet: "24-Hour Patient Booking Automation Checklist",
    painPoint: "reception desks missing incoming patient calls and appointment queries during busy clinic hours",
    dreamOutcome: "enable patients to book doctor consultation slots and get directions 24/7 on WhatsApp",
    targetAudience: "doctors and specialty clinics",
    revenueImpact: "Recovers 15–20 missed patient consultations/month, adding ₹30,000 to ₹75,000 in monthly collections.",
    auditDeliverable: "1. Peak-Hour Call Missed-Inquiry Recovery Map\n2. 24/7 Doctor Slot Booking Flow\n3. Automated Appointment Reminder & No-Show Reducer"
  },
  restaurantFood: {
    leadMagnet: "₹50,000/month Direct WhatsApp Ordering Calculator",
    painPoint: "losing 25% to 30% of your hard-earned margins on every order to Swiggy & Zomato",
    dreamOutcome: "drive repeat customers to re-order directly through your zero-commission WhatsApp digital menu",
    targetAudience: "popular restaurants and cloud kitchens",
    revenueImpact: "Saving 25% commission across 150 direct repeat orders saves ₹45,000–₹75,000 monthly in pure profits.",
    auditDeliverable: "1. Zero-Commission WhatsApp Digital Menu Architecture\n2. Dine-In Table QR to WhatsApp VIP Club Funnel\n3. Automated Weekend Re-order Broadcast System"
  },
  realEstate: {
    leadMagnet: "High-Net-Worth Plot & Villa Buyer Fast-Track System",
    painPoint: "inquiries going cold because property brochures and DTCP layout PDFs take hours to dispatch manually",
    dreamOutcome: "instantly qualify buyer budgets, dispatch verified layout maps, and schedule guided site visits",
    targetAudience: "real estate promoters and land developers",
    revenueImpact: "Closing just 1 extra plot booking/month pays for your entire digital automation 50x over.",
    auditDeliverable: "1. 30-Second DTCP Layout & Price-Sheet Dispatcher\n2. High-Net-Worth Buyer Budget Qualifier\n3. Site Visit Driver & Slot Booking Automation"
  },
  retailBoutique: {
    leadMagnet: "WhatsApp VIP Catalog & 60-Second Re-Order Engine",
    painPoint: "customers asking 'price please' on Instagram but abandoning before making an order",
    dreamOutcome: "convert Instagram comments into instant WhatsApp orders with UPI payment links",
    targetAudience: "boutiques and designer apparel brands",
    revenueImpact: "Recovers 25-35% of abandoned Instagram product inquiries into paid orders.",
    auditDeliverable: "1. 1-Click Instagram Direct to WhatsApp Catalog\n2. UPI / Razorpay Instant Payment Button\n3. Automated Restock VIP Notification Broadcast"
  },
  educationCoaching: {
    leadMagnet: "Zero-Staff Student Admissions & Fee Inquiry Automation Audit",
    painPoint: "parents inquiring about course syllabus and batches during evenings when admission staff is offline",
    dreamOutcome: "qualify student admission eligibility and book demo classes instantly 24/7",
    targetAudience: "academies and coaching institutes",
    revenueImpact: "Increases student batch enrollment conversion by 25–40% without hiring night staff.",
    auditDeliverable: "1. 24/7 Course Syllabus & Fee Schedule Auto-Responder\n2. Student Eligibility Pre-Screener\n3. 1-Click Free Trial Class Booking Funnel"
  },
  manufacturingB2B: {
    leadMagnet: "B2B RFP & Buyer Catalog Automated Dispatcher",
    painPoint: "delayed technical catalog dispatch to procurement managers looking for immediate quotes",
    dreamOutcome: "pre-qualify purchase order quantity and dispatch verified technical specs in 30 seconds",
    targetAudience: "manufacturers and industrial suppliers",
    revenueImpact: "Prevents high-value corporate buyers from bouncing to competing manufacturers.",
    auditDeliverable: "1. Instant B2B Technical Spec & Brochure Dispatcher\n2. Minimum Order Quantity (MOQ) Pre-Qualifier\n3. Direct Founder Call Scheduling Flow"
  },
  professionalServices: {
    leadMagnet: "Client Onboarding & Document Collection Automation Kit",
    painPoint: "chasing corporate clients for GST/tax documents and payment invoices manually",
    dreamOutcome: "streamline consultation bookings and automated document collection on WhatsApp",
    targetAudience: "CAs, legal consultants, and agency owners",
    revenueImpact: "Saves 15 hours of manual admin work weekly and eliminates lost billing hours.",
    auditDeliverable: "1. Automated Client Intake & Checklist Bot\n2. WhatsApp Secure Document Upload Collector\n3. Automated Retainer Payment Reminder Sequence"
  },
  ecommerceD2C: {
    leadMagnet: "Abandoned Cart WhatsApp Recovery & COD Verification Blueprint",
    painPoint: "high RTO (Return to Origin) on COD orders and cart abandonment without checkout",
    dreamOutcome: "verify COD delivery addresses in 30 seconds on WhatsApp and recover abandoned checkouts",
    targetAudience: "D2C ecommerce founders",
    revenueImpact: "Cuts fake RTO orders by 40% and boosts checkout conversion by 18-22%.",
    auditDeliverable: "1. 30-Second WhatsApp COD Address Confirmation Bot\n2. 1-Click UPI Discount Payment Link (Converts COD to Prepaid)\n3. Automated 30-Minute Abandoned Cart Recovery Hook"
  }
};

/**
 * Detect industry key from text or prospect record
 * @param {string} text
 * @returns {string}
 */
function resolveIndustryKey(text = '') {
  const t = text.toLowerCase();
  if (t.includes('construct') || t.includes('builder') || t.includes('civil') || t.includes('contractor')) return 'construction';
  if (t.includes('interior') || t.includes('decor')) return 'interiorDesign';
  if (t.includes('real estate') || t.includes('plot') || t.includes('property') || t.includes('developer')) return 'realEstate';
  if (t.includes('clinic') || t.includes('doctor') || t.includes('dental') || t.includes('health') || t.includes('hospital')) return 'clinicHealthcare';
  if (t.includes('restaur') || t.includes('cafe') || t.includes('food') || t.includes('hotel') || t.includes('kitchen')) return 'restaurantFood';
  if (t.includes('boutique') || t.includes('retail') || t.includes('saree') || t.includes('clothing') || t.includes('shop')) return 'retailBoutique';
  if (t.includes('educat') || t.includes('coach') || t.includes('academy') || t.includes('school') || t.includes('institute')) return 'educationCoaching';
  if (t.includes('manufactur') || t.includes('factory') || t.includes('industrial') || t.includes('b2b')) return 'manufacturingB2B';
  if (/\bca\b/i.test(t) || t.includes('legal') || t.includes('consult') || /\bagency\b/i.test(t) || t.includes('professional')) return 'professionalServices';
  if (t.includes('ecom') || t.includes('d2c') || t.includes('online store') || /\bapparel\s+brand\b/i.test(t)) return 'ecommerceD2C';

  // Fallback using detectIndustry helper
  const detected = detectIndustry(text);
  return detected?.id || 'construction';
}

/**
 * Generate Hormozi 5-Year Lead Magnet Outreach Script
 * @param {object} prospect
 * @returns {object}
 */
function generateOutreachScript(prospect = {}) {
  const owner = prospect.ownerName || prospect.name || 'there';
  const company = prospect.company || prospect.businessName || 'your business';
  const indKey = resolveIndustryKey(prospect.industry || prospect.businessName || '');
  const magnet = INDUSTRY_LEAD_MAGNETS[indKey] || INDUSTRY_LEAD_MAGNETS.construction;

  // WhatsApp-Adapted "Old Friend Open" + "I do X through Y to get Z" (3 short lines, zero spam links)
  const englishHook = `Hi ${owner}, quick question about *${company}* —

We help ${magnet.targetAudience} stop ${magnet.painPoint} using WhatsApp AI synced with your Tally/Sheets (done-for-you setup, zero manual effort).

Quick check: are you handling daily inquiries & follow-ups manually right now, or already automated?`;

  const tamilHook = `வணக்கம் ${owner}! *${company}* பற்றி ஒரு சின்ன கேள்வி —

நாங்கள் ${magnet.targetAudience}-க்கு ${magnet.painPoint} பிரச்சினையை WhatsApp AI + Tally/Sheets மூலம் 24/7 automate செய்து தருகிறோம் (நீங்கள் கஷ்டப்படத் தேவையில்லை, நாங்களே setup பண்ணுவோம்).

இப்போ உங்கள் daily enquiries & follow-ups எல்லாமே manual-ஆ பாக்குறீங்களா, இல்ல automate பண்ணியிருக்கீங்களா?`;

  return {
    industryKey: indKey,
    leadMagnetName: magnet.leadMagnet,
    revenueImpact: magnet.revenueImpact,
    painPoint: magnet.painPoint,
    dreamOutcome: magnet.dreamOutcome,
    auditDeliverable: magnet.auditDeliverable,
    englishHook,
    tamilHook,
    primaryMessage: englishHook
  };
}

/**
 * Generate the Audit Delivery message when prospect replies affirmatively
 * @param {object} prospect
 * @returns {string}
 */
function generateAuditDeliveryMessage(prospect = {}) {
  const owner = prospect.ownerName || prospect.name || 'there';
  const company = prospect.company || prospect.businessName || 'your business';
  const indKey = resolveIndustryKey(prospect.industry || '');
  const magnet = INDUSTRY_LEAD_MAGNETS[indKey] || INDUSTRY_LEAD_MAGNETS.construction;

  return `Great to connect with you, ${owner}! Here is how we automate the workflow for ${company} (*${magnet.leadMagnet}*):

${magnet.auditDeliverable}

⚙️ *What Else We Connect & Automate Inside WhatsApp:*
• *Existing Software Sync:* Voice/text entries straight into Tally Prime, Zoho Books, or Excel/Google Sheets
• *AI Photo Vault:* Upload site/work/bill photos on WhatsApp & retrieve them anytime on-demand
• *Instant Billing & Reminders:* Send customer payment invoices & automated payment reminders through WhatsApp, track expenses, and qualify leads 24/7

💡 *Financial Impact:* ${magnet.revenueImpact}

Which tools or software do you currently use to manage daily work (e.g., Tally, Excel, WhatsApp, or manual notebooks)?`;
}

/**
 * Format instructions for Gemini System Prompt when handling cold outreach replies
 * @returns {string}
 */
function formatOutreachEnginePrompt() {
  return `
==================================================
OUTREACH & LEAD GENERATION CHAT PLAYBOOK (WHATSAPP-ADAPTED SALES SYSTEM)
==================================================
When a cold prospect replies to our WhatsApp outreach (e.g. "Yes", "Manual", "Who is this?", "Send details", "Price?", "Not interested"):
1. CUSHION FIRST + VALUE DELTA (<5 MIN CHAT RULE):
   Never sound defensive or drop a giant brochure wall. Match their language (Tamil/Tanglish/English) in 2–4 crisp lines. If skeptical ("What is this?" / "Expensive"), use a Cushion Phrase first ("Totally understand / முழுமையாகப் புரிந்துகொள்கிறேன் சார்"), then frame Value Delta: Done-For-You WhatsApp AI connected to Tally/Sheets/Photo Vault saves ₹15,000+/mo in manual staff effort with zero compulsory monthly fees.
2. WALK THE 3 GATES ON WHATSAPP (MAX 1 QUESTION PER REPLY):
   - Need Gate: Ask 1 sharp question about their daily bottleneck (manual inquiries, Tally/bills, or site follow-ups).
   - Decision Maker & Timeline Gate: Understand if they run operations and want this live now (Hot) or later (Nurture).
   - Budget Allocation Gate: Recommend the right fit (Starter ₹9,999 / Pro ₹24,999 / Enterprise ₹49,999) ONLY with proof (/demo QR sandbox + abc-builders-madurai.vercel.app).
3. CHAT CLOSING (ASSUMPTION / 1-TO-10 CHECK / REFERRAL FALLBACK):
   - Once diagnosed, offer a concrete choice: try the 60-second QR Demo Sandbox or pick "Thursday / Friday" for a 10-min walkthrough.
   - If hesitant: ask gently "On 1–10 where are you right now, and what one detail would make it a 10?"
   - If not needed right now: politely ask for follow-up permission next month OR a referral in their network, then respect their answer.
4. TRANSITION TO CRM PIPELINE:
   Invoke saveLeadDetails once business details are shared so Suresh sees Hot vs Nurture leads in Daily Briefing.`;
}

/**
 * Generate Multi-Stage Follow-Up Message (Day 1, Day 3, Day 7, Day 14)
 * Focused on End-to-End AI Business Workflow Automation (Software Sync + Photo Vault + 24/7 Ops)
 * @param {object} prospect
 * @param {number} day - 1, 3, 7, or 14
 * @returns {object}
 */
function generateFollowUpMessage(prospect = {}, day = 1) {
  const owner = prospect.ownerName || prospect.name || 'there';
  const company = prospect.company || prospect.businessName || 'your business';
  const indKey = resolveIndustryKey(prospect.industry || prospect.businessName || '');
  const magnet = INDUSTRY_LEAD_MAGNETS[indKey] || INDUSTRY_LEAD_MAGNETS.construction;

  const stages = {
    1: {
      stageName: 'Day 1 - Value Delta & Zero-Effort Sync',
      english: `Hi ${owner}, Suresh here from Madurai (following up on *${company}*).

Instead of hiring extra office staff (₹15,000+/mo), our clients run billing, ${magnet.painPoint}, and 24/7 customer replies straight from WhatsApp + Tally/Sheets — one-time setup, zero headache.

Want me to send a 60-second live example you can test on your own phone?`,
      tamil: `வணக்கம் ${owner}, மதுரையிலிருந்து சுரேஷ் (*${company}* பற்றி சின்ன follow-up).

மாசம் ₹15,000+ staff salary செலவு இல்லாமல், WhatsApp + Tally/Sheets மூலமாகவே customer replies & daily work-ஐ 24/7 automate பண்ண முடியும் — one-time setup, நாங்களே முழுசா பண்ணித் தருவோம்.

உங்கள் போன்லயே 60 வினாடியில் test பண்ணிப் பார்க்கிற live demo அனுப்பலாமா?`
    },
    3: {
      stageName: 'Day 3 - Two-Choice Demo Close',
      english: `Hi ${owner}, quick check-in for *${company}*!

Which would help you more right now:
1) Testing our live WhatsApp AI bot directly on your phone (2 mins), or
2) Seeing our live client website & automation sample first?

Just reply 1 or 2!`,
      tamil: `வணக்கம் ${owner}, *${company}*-க்காக ஒரு சின்ன கேள்வி!

இப்போ உங்களுக்கு எது முதல்ல பாக்க வசதியா இருக்கும்:
1) உங்க போன்லயே Live WhatsApp AI Bot-ஐ 2 நிமிஷம் test பண்ணிப் பாக்குறதா,
2) இல்ல நாங்க பண்ணியிருக்கிற live client website & automation sample-ஐ பாக்குறதா?

1 அல்லது 2-னு மட்டும் reply பண்ணுங்க!`
    },
    7: {
      stageName: 'Day 7 - Permission Follow-Up & Referral Goal',
      english: `Hi ${owner}, looks like you're super busy with *${company}* this week!

No pressure at all — should I check back with you next month about automating WhatsApp/Tally, or do you happen to know another business owner who'd benefit from 24/7 AI lead handling?`,
      tamil: `வணக்கம் ${owner}, இந்த வாரம் *${company}* வேலைகளில் பிஸியா இருப்பீங்கன்னு புரியுது!

எந்த அவசரமும் இல்லை — அடுத்த மாதம் மறுபடி message பண்ணலாமா, இல்ல உங்க நண்பர்கள் business-ல யாருக்காவது WhatsApp AI automation தேவை இருக்கா?`
    },
    14: {
      stageName: 'Day 14 - Polite Breakup / Open Door',
      english: `Hi ${owner}, closing my follow-ups here so I don't crowd your WhatsApp!

Whenever *${company}* is ready for zero-effort WhatsApp AI + Tally/Website automation (with zero compulsory monthly fees), just drop a "Hi" anytime. Wishing you great growth!`,
      tamil: `வணக்கம் ${owner}, இனி அடிக்கடி message அனுப்பி தொந்தரவு செய்ய மாட்டேன்.

எப்போ *${company}*-க்கு WhatsApp AI + Tally/Website automation தேவைப்படுதோ (compulsory monthly fee இல்லாமல்), அப்போது ஒரு "Hi" மட்டும் அனுப்புங்க. நன்றி!`
    }
  };

  const selected = stages[day] || stages[1];
  return {
    day,
    stageName: selected.stageName,
    english: selected.english,
    tamil: selected.tamil,
    primaryMessage: selected.english
  };
}

module.exports = {
  INDUSTRY_LEAD_MAGNETS,
  resolveIndustryKey,
  generateOutreachScript,
  generateAuditDeliveryMessage,
  generateFollowUpMessage,
  formatOutreachEnginePrompt
};
