/**
 * ============================================================================
 *  WHATSAPP AI AGENT SWITCHER — BRAND & SERVER CONFIGURATION
 * ============================================================================
 *  Change the brand name, tagline, or WhatsApp number below when deploying
 *  to your new website / GoDaddy domain. No database setup required!
 */
window.SWITCHER_CONFIG = {
  // 1. Your Website Brand Name (Change this anytime!)
  brandName: 'WhatsApp AI Agent Switcher',
  brandSubtitle: 'Live WhatsApp Multi-Agent Switcher & Control Deck',
  brandShortCode: 'WA',

  // 2. Existing Render Backend Brain (Do NOT change unless you move Render URL)
  apiBase: 'https://whatsapp-assistant-iqpi.onrender.com',

  // 3. WhatsApp Bot Number (used for "Test on WhatsApp" quick button)
  whatsappNumber: '919361599097',

  // 4. Client Industry WhatsApp Agents Only (Same Persona IDs as Render Backend)
  agents: [
    {
      id: 'dhanam_internal',
      icon: '🏗️💼',
      category: 'Construction Ops',
      name: 'Dhanam Holdings Internal Ops',
      desc: 'Site Cash Flow • Owner vs Contractor Bills • Labor Attendance • Tally Prime Vouchers'
    },
    {
      id: 'meenakshi_traders',
      icon: '🛢️🏪',
      category: 'Edible Oils & Tally',
      name: 'Sri Meenakshi Traders (SMT)',
      desc: 'Edible Oils Wholesale Merchant • Gold Winner, Fortune, Gemini, Palm Oil • Cash/GST Pickups'
    },
    {
      id: 'builder',
      icon: '🏗️',
      category: 'Real Estate & Builder',
      name: 'Danam Holdings Builder AI',
      desc: 'Madurai Turnkey House Construction • ₹1,950–₹2,850/sq.ft • BOQ & Site Visits'
    },
    {
      id: 'plumber',
      icon: '⚡🔧',
      category: 'MEP Contracting',
      name: 'Arasan Electrical & Plumbing',
      desc: 'Site Photo Vault (Roof Concrete & Wall Chasing) • 10-Laborers Dispatch • Group & DM'
    },
    {
      id: 'restaurant',
      icon: '🍗',
      category: 'Food & Hospitality',
      name: 'Taj Hotel Madurai Biryani AI',
      desc: 'Seeraga Samba Dum Biryani • Live Menu • UPI String & Digital Pickup Token'
    },
    {
      id: 'wholesale',
      icon: '📦',
      category: 'B2B Wholesale',
      name: 'Annamaliyar Oil Store AI',
      desc: 'Wholesale Sunflower Oil (Boxes & Tins) • Live Sheet Stock • Strictly 1 Box/Tin MOQ'
    }
  ]
};
