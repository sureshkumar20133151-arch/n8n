const fs = require('fs');
const path = require('path');
const googleDriveService = require('./googleDriveService');

// Persistent storage file paths
const DATA_DIR = path.resolve(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const PHOTOS_ARCHIVE_FILE = path.resolve(DATA_DIR, 'electrical_plumbing_photos.json');
const LABORERS_FILE = path.resolve(DATA_DIR, 'laborers_list.json');
const TEA_HOLDERS_FILE = path.resolve(DATA_DIR, 'tea_cash_holders.json');

function loadTeaHolders() {
  try {
    if (fs.existsSync(TEA_HOLDERS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(TEA_HOLDERS_FILE, 'utf-8') || '{}');
      return {
        bySite: parsed.bySite || {},
        globalAllowed: Array.isArray(parsed.globalAllowed) ? parsed.globalAllowed : []
      };
    }
  } catch (e) { /* ignore */ }
  return { bySite: {}, globalAllowed: [] };
}

function saveTeaHolders(data) {
  try {
    fs.writeFileSync(TEA_HOLDERS_FILE, JSON.stringify(data, null, 2), 'utf-8');
  } catch (e) { /* ignore */ }
}

function namesMatch(a, b) {
  const ca = (a || '').toLowerCase().trim();
  const cb = (b || '').toLowerCase().trim();
  if (!ca || !cb) return false;
  return ca.includes(cb) || cb.includes(ca);
}

function checkTeaHolderAllowed(siteName, holderName) {
  const cfg = loadTeaHolders();
  const siteKey = Object.keys(cfg.bySite).find(k => namesMatch(k, siteName));
  if (siteKey) {
    const designated = cfg.bySite[siteKey];
    if (!namesMatch(designated, holderName)) {
      return { allowed: false, reason: 'site_designated', designated };
    }
    return { allowed: true };
  }
  if (cfg.globalAllowed.length > 0) {
    const ok = cfg.globalAllowed.some(h => namesMatch(h, holderName));
    if (!ok) {
      return { allowed: false, reason: 'global_list', allowedList: cfg.globalAllowed };
    }
  }
  return { allowed: true };
}

function getISTDateString(d = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
  } catch {
    const istOffset = 5.5 * 60 * 60 * 1000;
    return new Date(d.getTime() + istOffset).toISOString().split('T')[0];
  }
}

// Memory queue for on-demand image dispatch to WhatsApp (supports file paths & direct image buffers)
const queuedImages = new Map();
let lastActiveSiteName = 'Ponmeni';

function queueImage(chatId, imgData, caption = '') {
  if (!chatId) return;
  // Cleanup stale entries older than 5 minutes
  const now = Date.now();
  for (const [k, v] of queuedImages.entries()) {
    if (v.queuedAt && now - v.queuedAt > 5 * 60 * 1000) {
      queuedImages.delete(k);
    }
  }

  if (typeof imgData === 'string') {
    queuedImages.set(chatId, { filePath: imgData, buffer: null, caption, queuedAt: now });
  } else if (imgData && typeof imgData === 'object') {
    queuedImages.set(chatId, {
      filePath: imgData.filePath || null,
      buffer: imgData.buffer || null,
      caption: caption || imgData.caption || '',
      queuedAt: now
    });
  }
}

function getQueuedImage(chatId) {
  if (!chatId) return null;
  const item = queuedImages.get(chatId);
  queuedImages.delete(chatId);
  return item;
}

// Default initial laborers (synced with user's Google Sheet Laborers_Directory)
const DEFAULT_LABORERS = [
  {
    id: 1,
    name: "Prabhu (பிரபு)",
    role: "Fitter (ஃபிட்டர்)",
    skill: "Plumbing & Electrical Fitting",
    phone: "9600310448",
    status: "Active (On)",
    assignedSite: "All Sites / On Call"
  },
  {
    id: 3,
    name: "Paal Pandi (பால் பாண்டி)",
    role: "Helper (ஹெல்பர்)",
    skill: "Wall Chasing & Pipe Carrying",
    phone: "8098287117",
    status: "Active (On)",
    assignedSite: "All Sites / On Call"
  },
  {
    id: 4,
    name: "Sanjay (சஞ்சய்)",
    role: "Fitter (ஃபிட்டர்)",
    skill: "Roof Slab Conduit & Piping",
    phone: "7708123560",
    status: "Active (On)",
    assignedSite: "All Sites / On Call"
  },
  {
    id: 5,
    name: "Easwaren (ஈஸ்வரன்)",
    role: "Helper (ஹெல்பர்)",
    skill: "Material Handling & Site Support",
    phone: "8072842592",
    status: "Active (On)",
    assignedSite: "All Sites / On Call"
  },
  {
    id: 6,
    name: "Vicky (விக்கி)",
    role: "Fitter (ஃபிட்டர்)",
    skill: "Bathroom Plumbing & Sanitary Lines",
    phone: "9043205943",
    status: "Active (On)",
    assignedSite: "All Sites / On Call"
  },
  {
    id: 8,
    name: "Suresh (சுரேஷ்)",
    role: "Helper (ஹெல்பர்)",
    skill: "Site Assistance & Grooving",
    phone: "8072239594",
    status: "Active (On)",
    assignedSite: "All Sites / On Call"
  },
  {
    id: 11,
    name: "Muthu (முத்து)",
    role: "Fitter (ஃபிட்டர்)",
    skill: "Drainage & Water Supply Lines",
    phone: "6380895983",
    status: "Active (On)",
    assignedSite: "All Sites / On Call"
  },
  {
    id: 13,
    name: "Sathish (சதீஷ்)",
    role: "Owner (உரிமையாளர்)",
    skill: "Owner / Site Management & Supervision",
    phone: "9944256525",
    status: "Active (On)",
    assignedSite: "All Sites / Owner"
  }
];

function loadLaborers() {
  try {
    if (fs.existsSync(LABORERS_FILE)) {
      return JSON.parse(fs.readFileSync(LABORERS_FILE, 'utf-8'));
    }
  } catch (e) {
    console.warn('[PlumbingPersona] Error reading laborers file:', e.message);
  }
  // Initialize file with default laborers
  saveLaborers(DEFAULT_LABORERS);
  return DEFAULT_LABORERS;
}

function saveLaborers(list) {
  try {
    fs.writeFileSync(LABORERS_FILE, JSON.stringify(list, null, 2), 'utf-8');
  } catch (e) {
    console.error('[PlumbingPersona] Error saving laborers file:', e.message);
  }
}

function findLaborerByName(name) {
  if (!name) return null;
  const laborers = loadLaborers();
  const cleanInput = name.toLowerCase().replace(/[\(\)\[\]\{\}]/g, ' ').replace(/[\u0B80-\u0BFF]/g, '').trim().replace(/\s+/g, ' ');
  const cleanTamilInput = (name.match(/[\u0B80-\u0BFF]+/g) || []).join(' ').trim();

  // 1. Exact English or Tamil match on full name
  for (const l of laborers) {
    const lEng = l.name.toLowerCase().replace(/[\(\)\[\]\{\}]/g, ' ').replace(/[\u0B80-\u0BFF]/g, '').trim().replace(/\s+/g, ' ');
    const lTam = (l.name.match(/[\u0B80-\u0BFF]+/g) || []).join(' ').trim();

    if (cleanInput && lEng === cleanInput) return l;
    if (cleanTamilInput && lTam === cleanTamilInput) return l;
  }

  // 2. Specific multi-word check: 'paal pandi' must match 'Paal Pandi', NEVER 'Pandi'
  if (cleanInput.includes('paal') || cleanInput.includes('பால்')) {
    const paal = laborers.find(l => l.name.toLowerCase().includes('paal') || l.name.includes('பால்'));
    if (paal) return paal;
  }

  // 3. Exact word match
  for (const l of laborers) {
    const lEng = l.name.toLowerCase().replace(/[\(\)\[\]\{\}]/g, ' ').replace(/[\u0B80-\u0BFF]/g, '').trim().replace(/\s+/g, ' ');
    const words = lEng.split(' ');
    if (cleanInput && words.includes(cleanInput)) {
      if (lEng !== cleanInput && words.length > 1) continue;
      return l;
    }
  }

  // 4. Substring fallback (min 4 chars)
  for (const l of laborers) {
    const lEng = l.name.toLowerCase();
    // Never let bare "pandi" accidentally match "Paal Pandi"
    if (cleanInput === 'pandi' && lEng.includes('paal')) continue;
    if (cleanInput.length >= 4 && lEng.includes(cleanInput)) return l;
    if (cleanTamilInput.length >= 4 && l.name.includes(cleanTamilInput)) return l;
  }

  return null;
}

function getDefaultDailyRate(role) {
  const r = (role || '').toLowerCase();
  if (r.includes('owner') || r.includes('உரிமையாளர்')) return 0;
  if (r.includes('supervisor')) return 1100;
  if (r.includes('helper')) return 550;
  return 850; // default fitter / technician
}

function loadPhotosArchive() {
  try {
    if (fs.existsSync(PHOTOS_ARCHIVE_FILE)) {
      return JSON.parse(fs.readFileSync(PHOTOS_ARCHIVE_FILE, 'utf-8'));
    }
  } catch (e) {
    console.warn('[PlumbingPersona] Error reading photos archive:', e.message);
  }
  return [];
}

function savePhotosArchive(list) {
  try {
    fs.writeFileSync(PHOTOS_ARCHIVE_FILE, JSON.stringify(list, null, 2), 'utf-8');
  } catch (e) {
    console.error('[PlumbingPersona] Error saving photos archive:', e.message);
  }
}

// -------------------------------------------------------------
// PROFILE & KNOWLEDGE
// -------------------------------------------------------------
const CONTRACTOR_PROFILE = {
  companyName: "Arasan Electrical & Plumbing",
  contractorHead: "Arasan MEP Team / Suresh",
  contactNumber: "+91 93615 99097",
  whatsappNumber: "+91 93615 99097",
  location: "Madurai & South Tamil Nadu",
  specialization: "Concealed Conduit Piping, Slab Concrete Piping, Bathroom Diverter Plumbing, 3-Phase DB Wiring",
  stages: {
    roof_concrete: "ரூஃப் கான்கிரீட் பைப்ஸ் (Roof Slab Electrical & Plumbing Pipes)",
    wall_chasing: "கார்டி & கன்சீல்டு பைப்ஸ் (Wall Chasing / Concealed Switch Boxes & Pipes)",
    bathroom_plumbing: "பாத்ரூம் பிளம்பிங் (Bathroom Under-floor & In-wall Plumbing)",
    drainage_sewage: "டிரைனேஜ் & கழிவுநீர் பைப்ஸ் (External Drainage & Chamber Lines)",
    main_db: "மெயின் டிபி & எர்திங் (Main DB Board, Inverter & Earthing)"
  }
};

// -------------------------------------------------------------
// GEMINI TOOL DECLARATIONS
// -------------------------------------------------------------
const PLUMBING_ELECTRICAL_TOOLS = [{
  functionDeclarations: [
    {
      name: 'logSitePhotos',
      description: 'Call this tool when the contractor, supervisor, or worker uploads photos with a voice note or text caption regarding site electrical or plumbing work. It records the site, stage, and Google Drive archive details.',
      parameters: {
        type: 'OBJECT',
        properties: {
          siteName: {
            type: 'STRING',
            description: 'Name of the construction site (e.g., Ram Nagar, Anna Nagar, Selvapuram, K.Pudur, HMS Colony)'
          },
          stage: {
            type: 'STRING',
            description: 'Stage or category of work: Roof_Concrete_Pipes, Wall_Chasing_Pipes, Bathroom_Plumbing, Profile_LED_Work, Drainage_Sewage, Main_DB_Wiring, False_Ceiling_Wiring, or any custom site stage name'
          },
          workType: {
            type: 'STRING',
            description: 'Trade category: Electrical, Plumbing, or Both'
          },
          notes: {
            type: 'STRING',
            description: 'Summary of what was reported in the voice note or text'
          },
          photoCount: {
            type: 'INTEGER',
            description: 'Number of photos attached or received'
          }
        },
        required: ['siteName', 'stage']
      }
    },
    {
      name: 'fetchSitePhotos',
      description: 'Call this tool whenever anyone (owner, client, supervisor, or laborer in WhatsApp DM or Group) requests photos for a site or stage, or says "Send picture not link", "போட்டோ அனுப்பு", "latest photo காட்டு". If the user does not specify a site name, omit it or pass empty string, and the tool will automatically use the current active site (e.g. Ponmeni, Aanaiyur).',
      parameters: {
        type: 'OBJECT',
        properties: {
          siteName: {
            type: 'STRING',
            description: 'Name of the site (e.g. Ponmeni, Aanaiyur, Ramnad, HMS Colony). If not mentioned by user, leave blank to use the active site.'
          },
          stage: {
            type: 'STRING',
            description: 'Specific stage requested or All (e.g. Profile_LED_Work, Roof_Concrete_Pipes, All)'
          }
        }
      }
    },
    {
      name: 'renameOrUpdateSiteStage',
      description: 'Call this tool when the contractor asks to rename or change a site stage, folder, or category in Google Drive (e.g. rename "Main_DB_Wiring" to "Profile_LED_Work" for HMS Colony).',
      parameters: {
        type: 'OBJECT',
        properties: {
          siteName: {
            type: 'STRING',
            description: 'Name of the site (e.g. HMS Colony, Ramnad)'
          },
          oldStage: {
            type: 'STRING',
            description: 'The current or old stage/folder name to change (e.g. Main_DB_Wiring)'
          },
          newStage: {
            type: 'STRING',
            description: 'The new desired stage/folder name (e.g. Profile_LED_Work)'
          }
        },
        required: ['siteName', 'oldStage', 'newStage']
      }
    },
    {
      name: 'getLaborersList',
      description: 'Call this tool whenever someone in the WhatsApp Group or DM asks for the workers/laborers list, contacts, or a specific worker like plumber or electrician (e.g. "லேபர்ஸ் லிஸ்ட் அனுப்பு", "plumber phone number", "who is working on Ram Nagar site").',
      parameters: {
        type: 'OBJECT',
        properties: {
          roleFilter: {
            type: 'STRING',
            description: 'Filter by trade or role (e.g. Plumber, Electrician, Chasing, Supervisor, or All)'
          },
          siteFilter: {
            type: 'STRING',
            description: 'Filter by site name if looking for workers assigned to a specific site'
          }
        }
      }
    },
    {
      name: 'addOrUpdateLaborer',
      description: 'Call this tool to add a new worker/laborer or update a laborer phone number or site assignment in the team directory.',
      parameters: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING', description: 'Name of the worker' },
          role: { type: 'STRING', description: 'Job role: Plumber, Electrician, Helper, Supervisor, etc.' },
          phone: { type: 'STRING', description: 'Worker mobile number' },
          assignedSite: { type: 'STRING', description: 'Site currently assigned to' },
          skill: { type: 'STRING', description: 'Specific skill or specialization' }
        },
        required: ['name', 'phone', 'role']
      }
    },
    {
      name: 'recordDailyAttendance',
      description: 'Call this tool when Suresh or supervisors report daily attendance, which worker went to which site (e.g. "Prabhu went to Ramnad today", "Vicky at HMS Colony"), attendance status (Full Day / Half Day), and any cash advance taken that day.',
      parameters: {
        type: 'OBJECT',
        properties: {
          workerName: {
            type: 'STRING',
            description: 'Name of the worker (e.g. Prabhu, Pandi, Paal Pandi, Sanjay, Vicky, Easwaren, Kumareson, Suresh, Aswin, Muthu, Dhilip)'
          },
          siteName: {
            type: 'STRING',
            description: 'Name of the site they worked at (e.g. Ramnad, HMS Colony, Ponmeni, Anna Nagar)'
          },
          status: {
            type: 'STRING',
            description: 'Attendance status: "Present" (Full day), "Half Day", or "Absent"'
          },
          dailyRate: {
            type: 'NUMBER',
            description: 'Daily wage rate in Rs (default ₹850 for Fitters, ₹550 for Helpers, ₹1,100 for Supervisors unless specified)'
          },
          advanceAmount: {
            type: 'NUMBER',
            description: 'Cash/UPI advance taken on that day in Rs (0 if none)'
          },
          advanceNotes: {
            type: 'STRING',
            description: 'Reason for advance (e.g. Tea & snacks, petrol, personal)'
          },
          date: {
            type: 'STRING',
            description: 'Date in YYYY-MM-DD format (defaults to today)'
          },
          workType: {
            type: 'STRING',
            enum: ['Electrical', 'Plumbing', 'Both', 'General'],
            description: 'Type of work done on site today: "Electrical" or "Plumbing" (auto-inferred from worker role if omitted)'
          }
        },
        required: ['workerName', 'siteName']
      }
    },
    {
      name: 'recordLaborAdvance',
      description: 'Call this tool when any worker is given a cash or UPI advance on any day (e.g. "பிரபுவுக்கு 500 அட்வான்ஸ் கொடுத்தேன்", "Paal Pandi advance 300"). Logs to Google Sheet so it is automatically deducted from their weekend salary.',
      parameters: {
        type: 'OBJECT',
        properties: {
          workerName: {
            type: 'STRING',
            description: 'Name of the worker receiving the advance'
          },
          advanceAmount: {
            type: 'NUMBER',
            description: 'Amount in Rupees given as advance'
          },
          reason: {
            type: 'STRING',
            description: 'Reason for advance (e.g. Tea, lunch, petrol, personal)'
          },
          date: {
            type: 'STRING',
            description: 'Date in YYYY-MM-DD format (defaults to today)'
          }
        },
        required: ['workerName', 'advanceAmount']
      }
    },
    {
      name: 'calculateWeeklySalarySettlement',
      description: 'Call this tool when Suresh or anyone asks for weekend salary, wages, or settlement (e.g. "பிரபு சம்பளம் எவ்வளவு", "வாரம் சம்பள கணக்கு போடு", "Prabhu salary settlement", "calculate weekend wages for all"). Automatically sums days worked, calculates gross wages, subtracts all advances taken during the period, logs the finalized settlement into Google Sheet, and gives a complete Tamil breakdown.',
      parameters: {
        type: 'OBJECT',
        properties: {
          workerName: {
            type: 'STRING',
            description: 'Name of the specific worker (or "All" for all workers)'
          },
          weekPeriod: {
            type: 'STRING',
            description: 'Week label or date range (e.g. "This Week", "Nov 17 - Nov 23")'
          },
          autoRecord: {
            type: 'BOOLEAN',
            description: 'Whether to append this calculation into the Weekly_Salary_Settlement sheet (default true)'
          }
        }
      }
    },
    {
      name: 'markSalaryAsPaid',
      description: 'Call this tool whenever Suresh (owner/contractor) sends a message in WhatsApp confirming that wages/salary have been paid or settled (e.g. "salary paid", "சம்பளம் கொடுத்தாச்சு", "paid", "Prabhu salary paid", "weekend salary settled", "all salary paid"). Updates Weekly_Salary_Settlement in Google Sheets so Payment Status becomes "Paid" and Paid Date is recorded.',
      parameters: {
        type: 'OBJECT',
        properties: {
          workerName: {
            type: 'STRING',
            description: 'Name of the worker whose salary was paid, or "All" if all workers were paid'
          },
          paidDate: {
            type: 'STRING',
            description: 'The date payment was issued (defaults to today or weekend date in YYYY-MM-DD format)'
          }
        }
      }
    },
    {
      name: 'queryDailyAttendance',
      description: 'Call this tool whenever Suresh or anyone asks ANY question about attendance, site assignments, leaves, or daily advances (e.g. "who went to Aanaiyur site today?", "இன்னைக்கு யார் லீவ்?", "show today attendance", "20 Nov attendance status", "Prabhu எந்த சைட் போனாரு?", "யார் யார் வேலைக்கு வந்தாங்க?"). Reads live from Daily_Attendance_Site_Log sheet.',
      parameters: {
        type: 'OBJECT',
        properties: {
          date: {
            type: 'STRING',
            description: 'Date to query (e.g. "2026-11-20", or defaults to today YYYY-MM-DD)'
          },
          siteName: {
            type: 'STRING',
            description: 'Optional filter by site name (e.g. "Aanaiyur", "Sevugan 2nd street")'
          },
          workerName: {
            type: 'STRING',
            description: 'Optional filter by worker name (e.g. "Prabhu", "Sanjay")'
          },
          statusFilter: {
            type: 'STRING',
            description: 'Optional filter by status: "Present", "Leave" / "Absent", or "All"'
          }
        }
      }
    },
    {
      name: 'correctAttendanceRecord',
      description: 'Call this tool whenever Suresh or a supervisor corrects an attendance mistake (e.g. "Pandi இல்ல Paal Pandi", "correct attendance for Paal Pandi", "change Pandi to Paal Pandi for Aanaiyur site"). Directly updates and corrects the row in Google Sheet Daily_Attendance_Site_Log.',
      parameters: {
        type: 'OBJECT',
        properties: {
          date: {
            type: 'STRING',
            description: 'Date of the record to correct (defaults to today YYYY-MM-DD)'
          },
          wrongWorkerName: {
            type: 'STRING',
            description: 'The name that was wrongly recorded (e.g. Pandi)'
          },
          correctWorkerName: {
            type: 'STRING',
            description: 'The correct worker name (e.g. Paal Pandi)'
          },
          siteName: {
            type: 'STRING',
            description: 'Site name (optional, keeps existing if not passed)'
          },
          status: {
            type: 'STRING',
            description: 'Attendance status (optional, defaults to Present)'
          },
          advanceAmount: {
            type: 'NUMBER',
            description: 'Advance amount if any (optional)'
          }
        },
        required: ['wrongWorkerName', 'correctWorkerName']
      }
    },
    {
      name: 'recordSiteBill',
      description: 'Call this tool whenever a site bill photo or purchase details are shared in the WhatsApp group (e.g. "Aanaiyur site bill 1800 paid by Suresh contractor account", or when an image of a bill/receipt/invoice is uploaded). Extracts date, site name, worker who purchased, who paid out at the shop (paidOutBy: Arasan Owner / Worker / Contractor / House Owner), whose expense it is / who owes this money (billOwedBy: Contractor / House Owner / Arasan Self), amount in ₹, collection status (collectionStatus: "Pending Collection" or "Received"), and bill details. Uploads image to Google Drive and appends row to Site_Bills_Log tab.',
      parameters: {
        type: 'OBJECT',
        properties: {
          siteName: {
            type: 'STRING',
            description: 'Name of the site (e.g. Aanaiyur, Sevugan 2nd street)'
          },
          amount: {
            type: 'NUMBER',
            description: 'Total bill amount in Rupees (e.g. 1800, 3500)'
          },
          workerName: {
            type: 'STRING',
            description: 'Name of worker who made the purchase (e.g. Prabhu, Vicky, Suresh)'
          },
          paidOutBy: {
            type: 'STRING',
            description: 'Who paid money at the shop right now: "Arasan Owner", "Worker", "Contractor", or "House Owner"'
          },
          billOwedBy: {
            type: 'STRING',
            description: 'Whose expense is this / Who owes this money: "Contractor" (e.g. Rama chandran, Sabiek), "House Owner", or "Arasan Self"'
          },
          collectionStatus: {
            type: 'STRING',
            description: 'Collection status: "Pending Collection" (if Arasan owner paid and money needs to be collected from contractor/owner) or "Received" (if already collected/paid directly or amount received)'
          },
          details: {
            type: 'STRING',
            description: 'Materials or items purchased (e.g. CPVC pipes, bend, modular box, wire)'
          },
          date: {
            type: 'STRING',
            description: 'Date on bill (defaults to today YYYY-MM-DD)'
          },
          trade: {
            type: 'STRING',
            enum: ['Electrical', 'Plumbing', 'Common'],
            description: 'Trade for profit split: Electrical, Plumbing, or Common (default Common)'
          }
        },
        required: ['siteName', 'amount']
      }
    },
    {
      name: 'markBillAsReceived',
      description: 'Call this tool whenever Suresh (owner) or anyone confirms that money for a site bill has been collected or received from Contractor or House Owner (e.g. "Aanaiyur bill Rama chandran காசு குடுத்துட்டாரு", "கான்ட்ராக்டர்ட்ட காசு வாங்கியாச்சு", "பில் அமௌன்ட் ரிசீவ்டு", "settled bill 1800", "received bill money"). Updates Collection Status in Site_Bills_Log from Pending Collection to Received.',
      parameters: {
        type: 'OBJECT',
        properties: {
          siteName: {
            type: 'STRING',
            description: 'Name of the site (e.g. Aanaiyur, Sevugan 2nd street)'
          },
          billOwedBy: {
            type: 'STRING',
            description: 'Who gave the money: Contractor name (e.g. Rama chandran, Sabiek) or "Contractor" or "House Owner"'
          },
          amount: {
            type: 'NUMBER',
            description: 'Bill amount settled/received in ₹ (optional, e.g. 1800)'
          },
          notes: {
            type: 'STRING',
            description: 'Optional remarks or payment mode (cash, gpay)'
          }
        },
        required: ['siteName']
      }
    },
    {
      name: 'querySiteBillsAndBalances',
      description: 'Call this tool whenever someone asks how much bill money is pending to be collected, or asks for a breakdown of expenses/balances by site or contractor/house owner (e.g. "Aanaiyur சைட்ல கான்ட்ராக்டர்ட்ட இன்னும் எவ்வளவு காசு வாங்கணும்?", "யாரெல்லாம் காசு தரணும்?", "pending bills summary", "ஹவுஸ் ஓனர் எவ்வளவு தரணும்?"). Summarizes pending and settled bills from Site_Bills_Log.',
      parameters: {
        type: 'OBJECT',
        properties: {
          siteName: {
            type: 'STRING',
            description: 'Optional site name to filter by (or "all" for all sites)'
          },
          statusFilter: {
            type: 'STRING',
            description: 'Filter: "pending", "received", or "all"'
          }
        }
      }
    },
    {
      name: 'fetchSiteBills',
      description: 'Call this tool whenever anyone asks for site bills, expense reports, or asks to see bill photos (e.g. "Aanaiyur bill photo காட்டு", "send site bills for Aanaiyur", "show yesterday bills", "bill picture அனுப்பு"). Queries Site_Bills_Log and dispatches the actual bill image to WhatsApp.',
      parameters: {
        type: 'OBJECT',
        properties: {
          siteName: {
            type: 'STRING',
            description: 'Name of the site (e.g. Aanaiyur, Sevugan 2nd street)'
          },
          date: {
            type: 'STRING',
            description: 'Optional date filter (YYYY-MM-DD)'
          }
        },
        required: ['siteName']
      }
    },
    {
      name: 'deleteAttendanceRecord',
      description: 'Call this tool when Suresh or supervisor explicitly asks to delete/remove a mistaken attendance row from Google Sheets (e.g. "சஞ்சய் அட்ரன்டன்ஸை டெலீட் பண்ணு", "delete attendance for Prabhu today", "remove attendance row"). Physically deletes the row from Daily_Attendance_Site_Log.',
      parameters: {
        type: 'OBJECT',
        properties: {
          workerName: {
            type: 'STRING',
            description: 'Name of the worker whose attendance row should be deleted'
          },
          date: {
            type: 'STRING',
            description: 'Date of attendance (defaults to today YYYY-MM-DD)'
          }
        },
        required: ['workerName']
      }
    },
    {
      name: 'deleteSiteBill',
      description: 'Call this tool when Suresh or supervisor asks to delete a wrongly entered site bill from Google Sheet and trash the bill photo in Drive (e.g. "அந்த 1800 பில்லை டெலீட் பண்ணு", "delete Aanaiyur bill", "remove bill"). Physically deletes row from Site_Bills_Log and trashes Drive file.',
      parameters: {
        type: 'OBJECT',
        properties: {
          siteName: {
            type: 'STRING',
            description: 'Site name of the bill to delete'
          },
          amount: {
            type: 'NUMBER',
            description: 'Bill amount in ₹'
          },
          date: {
            type: 'STRING',
            description: 'Optional date of the bill'
          }
        },
        required: ['siteName']
      }
    },
    {
      name: 'manageLiveBehaviorRule',
      description: 'Call this tool when Suresh (owner) asks in conversational Tamil or English to add, view, or remove a live behavior rule for the bot (e.g. "புது ரூல் ஆட் பண்ணு: தொழிலாளர்களின் நம்பரை தரக்கூடாது", "ரூல்ஸ் காட்டு", "rule தூக்கு/டெலீட் பண்ணு", "new rule: always greet with Vanakkam"). Updates live rules stored in admin_rules.json.',
      parameters: {
        type: 'OBJECT',
        properties: {
          action: {
            type: 'STRING',
            enum: ['add', 'list', 'delete', 'clear'],
            description: 'Action to perform: add (add new rule), list (show all active rules), delete (remove rule by index), clear (remove all rules)'
          },
          ruleText: {
            type: 'STRING',
            description: 'The behavior rule text to add (for action="add")'
          },
          ruleIndex: {
            type: 'NUMBER',
            description: 'The rule number/index to remove (for action="delete")'
          }
        },
        required: ['action']
      }
    },
    {
      name: 'logToolsCheckout',
      description: 'Call this tool when workers take tools/equipment to a site (e.g. "அண்ணா நகர் சைட்டுக்கு ட்ரில்லிங் மெஷின், கடப்பாறை, மம்பட்டி, கயிறு பிரபு பொறுப்பு", "Ram Nagar site tools: 1 drilling machine, 2 spades with Pandi"). Logs each tool into Google Sheet Tools_Tracking_Log as "Out at Site".',
      parameters: {
        type: 'OBJECT',
        properties: {
          siteName: {
            type: 'STRING',
            description: 'Site name where tools are taken (e.g. Anna Nagar, Ponmeni, Ram Nagar)'
          },
          responsiblePerson: {
            type: 'STRING',
            description: 'Name of the worker/supervisor responsible for the tools (e.g. Prabhu, Pandi)'
          },
          tools: {
            type: 'ARRAY',
            description: 'List of tools taken to the site',
            items: {
              type: 'OBJECT',
              properties: {
                toolName: {
                  type: 'STRING',
                  description: 'Tool name (e.g. Drilling Machine, கடப்பாறை, மம்பட்டி, தும்புச்சாக்கு / கயிறு, Chaser Machine)'
                },
                quantity: {
                  type: 'NUMBER',
                  description: 'Quantity of this tool (default 1)'
                }
              },
              required: ['toolName']
            }
          },
          date: {
            type: 'STRING',
            description: 'Date in YYYY-MM-DD format (defaults to today IST)'
          },
          notes: {
            type: 'STRING',
            description: 'Optional notes'
          }
        },
        required: ['siteName', 'responsiblePerson', 'tools']
      }
    },
    {
      name: 'updateToolsReturn',
      description: 'Call this tool when tools are returned from a site OR reported as left behind at a site (e.g. "அண்ணா நகர் டூல்ஸ் எல்லாம் திரும்ப வந்துருச்சு", "Ponmeni site drilling machine returned", "அண்ணா நகர்ல மம்பட்டி மட்டும் அங்கயே வச்சிட்டு வந்துட்டாங்க"). Updates Tools_Tracking_Log status to "Returned" or "Left at Site".',
      parameters: {
        type: 'OBJECT',
        properties: {
          siteName: {
            type: 'STRING',
            description: 'Site name where tools were taken'
          },
          toolNames: {
            type: 'ARRAY',
            description: 'Specific tool names to update. Leave empty to update ALL unreturned tools at that site.',
            items: { type: 'STRING' }
          },
          status: {
            type: 'STRING',
            enum: ['Returned', 'Left at Site'],
            description: '"Returned" if brought back safely, "Left at Site" if left behind at the site'
          },
          notes: {
            type: 'STRING',
            description: 'Optional remarks (e.g. stored in storeroom)'
          }
        },
        required: ['siteName', 'status']
      }
    },
    {
      name: 'queryToolsStatus',
      description: 'Call this tool when anyone asks which tools are out at sites, missing, left behind, or where a specific tool is (e.g. "என்னென்ன டூல்ஸ் இன்னும் திரும்ப வரல?", "ட்ரில்லிங் மெஷின் எந்த சைட்ல இருக்கு?", "missing tools list", "Anna Nagar tools"). Reads live from Google Sheet Tools_Tracking_Log.',
      parameters: {
        type: 'OBJECT',
        properties: {
          siteName: {
            type: 'STRING',
            description: 'Optional site name filter (use "all" for all sites)'
          },
          toolName: {
            type: 'STRING',
            description: 'Optional tool name filter (e.g. Drilling, கடப்பாறை, மம்பட்டி)'
          },
          responsiblePerson: {
            type: 'STRING',
            description: 'Optional worker name filter'
          },
          statusFilter: {
            type: 'STRING',
            enum: ['pending', 'returned', 'left', 'all'],
            description: '"pending" (default: Out at Site + Left at Site), "returned", "left", or "all"'
          }
        }
      }
    },
    {
      name: 'logSiteTeaExpense',
      description: 'Call this tool when recording site tea/snacks expense given to ONE designated responsible person at a site (NOT personal salary advance). E.g. "அண்ணா நகர் 3 லேபர் (பிரபு, பாண்டி, மணி) டீ காசு பிரபு கிட்ட ₹150 கொடுத்தேன்", "Ponmeni tea cash ₹100 to Sanjay". Blocks duplicate tea cash to a different person at the same site on the same day unless allowExtra=true.',
      parameters: {
        type: 'OBJECT',
        properties: {
          siteName: {
            type: 'STRING',
            description: 'Site name (e.g. Anna Nagar, Ponmeni)'
          },
          laborCount: {
            type: 'NUMBER',
            description: 'Number of laborers at that site today (e.g. 3, 2)'
          },
          workersList: {
            type: 'STRING',
            description: 'Comma-separated names of workers at that site (e.g. "Prabhu, Pandi, Mani")'
          },
          teaCashHolder: {
            type: 'STRING',
            description: 'The ONE designated person who received/holds the tea cash wallet'
          },
          entryType: {
            type: 'STRING',
            enum: ['Cash_Given', 'Expense_Spent'],
            description: 'Cash_Given when boss/Suresh sends lump-sum petty cash (e.g. ₹500 or ₹1000 to Vicky); Expense_Spent when worker/lead reports spending from that cash on tea or emergency site materials'
          },
          category: {
            type: 'STRING',
            enum: ['Top_Up', 'Tea_Snacks', 'Site_Material_Bill'],
            description: 'Top_Up (for Cash_Given), Tea_Snacks (tea/vada/snacks), or Site_Material_Bill (when emergency electrical/plumbing material was bought out of tea cash and needs recovery from Contractor/Owner)'
          },
          timeSlot: {
            type: 'STRING',
            enum: ['Morning', 'Afternoon', 'Evening', 'Night', 'Lump-Sum'],
            description: 'Time slot when tea/expense occurred: Morning, Afternoon, Evening, Night, or Lump-Sum'
          },
          billOwedBy: {
            type: 'STRING',
            enum: ['Contractor', 'House Owner', 'Self'],
            description: 'For category=Site_Material_Bill: who owes this material bill back (default Contractor)'
          },
          amount: {
            type: 'NUMBER',
            description: 'Amount in INR (₹)'
          },
          date: {
            type: 'STRING',
            description: 'Date in YYYY-MM-DD format (defaults to today IST)'
          },
          notes: {
            type: 'STRING',
            description: 'Optional notes (e.g. GPay, 2 bends + tape, morning tea)'
          },
          allowExtra: {
            type: 'BOOLEAN',
            description: 'Set true ONLY if Suresh explicitly approves another top-up even when balance > 0'
          },
          trade: {
            type: 'STRING',
            enum: ['Electrical', 'Plumbing', 'Common'],
            description: 'Trade for profit split: Electrical, Plumbing, or Common (default Common)'
          }
        },
        required: ['siteName', 'teaCashHolder', 'amount']
      }
    },
    {
      name: 'querySiteTeaExpenses',
      description: 'Call this tool when anyone asks about site tea cash, who holds tea money at a site, or daily/total tea expenses (e.g. "இன்னைக்கு சைட் டீ காசு யாருக்கு கொடுத்தோம்?", "Anna Nagar tea cash", "tea expense summary"). Reads live from Google Sheet Site_Tea_Expense_Log.',
      parameters: {
        type: 'OBJECT',
        properties: {
          date: {
            type: 'STRING',
            description: 'Optional date filter in YYYY-MM-DD format (leave empty for today or all)'
          },
          siteName: {
            type: 'STRING',
            description: 'Optional site name filter'
          },
          holderName: {
            type: 'STRING',
            description: 'Optional tea cash holder name filter'
          }
        }
      }
    },
    {
      name: 'manageTeaCashHolder',
      description: 'Set, list, or remove the ONLY authorized/designated person(s) allowed to receive tea cash per site or globally (e.g. "பொன்மேனி சைட் டீ காசு சஞ்சய்க்கு மட்டும் தான்", "டீ காசு பிரபு, சஞ்சய், விக்கி கிட்ட மட்டும் கொடு", "tea cash holders list").',
      parameters: {
        type: 'OBJECT',
        properties: {
          action: {
            type: 'STRING',
            enum: ['set_site', 'set_global', 'list', 'remove_site'],
            description: 'Action: set_site (assign 1 person for a site), set_global (set allowed list across all sites), list (show current authorized holders), remove_site (clear site rule)'
          },
          siteName: {
            type: 'STRING',
            description: 'Site name (for set_site / remove_site)'
          },
          holderName: {
            type: 'STRING',
            description: 'The ONE authorized person name for that site (for set_site)'
          },
          allowedHolders: {
            type: 'ARRAY',
            items: { type: 'STRING' },
            description: 'List of authorized tea cash holder names (for set_global)'
          }
        },
        required: ['action']
      }
    },
    {
      name: 'manageSiteMaster',
      description: 'Call this tool when Suresh adds a new site or updates site work contract details across any of the 3 work types: (1) Sqft_Contract (builder sq.ft rate), (2) Daily_Salary (சில்லறை / local 1-2 day per-day salary work), (3) Fixed_LumpSum (total budget fixed rate e.g. ₹20,000, where materialPaidBy can be Buyer or Self). Saves to Google Sheet Sites_Master_Profit with live auto-deducting formulas.',
      parameters: {
        type: 'OBJECT',
        properties: {
          siteName: {
            type: 'STRING',
            description: 'Site or job name (e.g. Ponmeni, Anna Nagar, Ram Nagar House Repair)'
          },
          workType: {
            type: 'STRING',
            enum: ['Sqft_Contract', 'Daily_Salary', 'Fixed_LumpSum'],
            description: 'Work billing model: Sqft_Contract (sq.ft rate with builder), Daily_Salary (local 1-2 day per-day salary work), Fixed_LumpSum (fixed total budget like ₹20,000)'
          },
          engineerName: {
            type: 'STRING',
            description: 'Builder, Engineer, Contractor, or House Owner name (e.g. Ramachandran, Sabiek, Murugan)'
          },
          sqftArea: {
            type: 'NUMBER',
            description: 'For Sqft_Contract: total area in sq.ft (e.g. 1500)'
          },
          sqftRate: {
            type: 'NUMBER',
            description: 'For Sqft_Contract: rate per sq.ft in INR (e.g. 120)'
          },
          fixedBudgetAmount: {
            type: 'NUMBER',
            description: 'For Fixed_LumpSum (e.g. 20000) or Daily_Salary agreed total bill amount in INR'
          },
          materialPaidBy: {
            type: 'STRING',
            enum: ['Buyer', 'Self'],
            description: 'Who pays for materials: Buyer (builder/owner supplies material) or Self (we buy materials out of the ₹20,000 fixed budget)'
          },
          status: {
            type: 'STRING',
            enum: ['Active', 'Completed', 'On Hold'],
            description: 'Site status (default Active)'
          },
          electricalRate: {
            type: 'NUMBER',
            description: 'Optional Electrical-only sq.ft rate in INR (e.g. 70)'
          },
          plumbingRate: {
            type: 'NUMBER',
            description: 'Optional Plumbing-only sq.ft rate in INR (e.g. 50)'
          },
          electricalBudget: {
            type: 'NUMBER',
            description: 'Optional Electrical-only fixed contract amount in INR (e.g. 105000)'
          },
          plumbingBudget: {
            type: 'NUMBER',
            description: 'Optional Plumbing-only fixed contract amount in INR (e.g. 75000)'
          }
        },
        required: ['siteName']
      }
    },
    {
      name: 'getSiteProfitReport',
      description: 'Call this tool when Suresh asks for site profit, how much labor charge was spent on Electrical vs Plumbing at a site, or list of all sites with contract amount and remaining profit (e.g. "பொன்மேனி சைட் ப்ராஃபிட் எவ்வளவு?", "அண்ணா நகர் எலக்ட்ரிக்கல் vs பிளம்பிங் லேபர் சார்ஜ் எவ்வளவு?", "all sites profit report", "site list").',
      parameters: {
        type: 'OBJECT',
        properties: {
          siteName: {
            type: 'STRING',
            description: 'Site name to check, or "all" for all sites'
          },
          engineerName: {
            type: 'STRING',
            description: 'Optional Engineer/Contractor name filter'
          }
        }
      }
    },
    {
      name: 'recordSitePayment',
      description: 'Call this tool when Suresh receives a stage/part payment or lump-sum payment from an Engineer/Contractor (e.g. "ராமச்சந்திரன் ₹50,000 கொடுத்தாரு", "பொன்மேனி சைட்டுக்கு ₹20,000 வாங்கியாச்சு", "split 25000 for Ponmeni and 25000 for Aanaiyur"). If multiple sites exist under that contractor and splits are NOT specified yet, it lists the sites with their labor charges and asks the user how to split the amount before saving!',
      parameters: {
        type: 'OBJECT',
        properties: {
          engineerName: {
            type: 'STRING',
            description: 'Engineer or Contractor name who paid (e.g. Ramachandran, Sabiek)'
          },
          totalAmount: {
            type: 'NUMBER',
            description: 'Total payment amount received in INR (e.g. 50000, 20000)'
          },
          splits: {
            type: 'ARRAY',
            description: 'Optional site-wise split confirmed by the user. Leave empty if user has not specified which site(s) or how much per site!',
            items: {
              type: 'OBJECT',
              properties: {
                siteName: { type: 'STRING', description: 'Site name' },
                amount: { type: 'NUMBER', description: 'Amount allocated to this site in INR' }
              },
              required: ['siteName', 'amount']
            }
          },
          paymentMode: {
            type: 'STRING',
            description: 'Cash, GPay, Bank Transfer, Cheque (default Cash/UPI)'
          },
          stageNotes: {
            type: 'STRING',
            description: 'Stage or purpose note (e.g. Stage 1, Roof Concrete, Labor salary advance)'
          },
          date: {
            type: 'STRING',
            description: 'Date in YYYY-MM-DD format (defaults to today IST)'
          },
          trade: {
            type: 'STRING',
            enum: ['Electrical', 'Plumbing', 'Common'],
            description: 'Trade for this payment: Electrical, Plumbing, or Common (default Common)'
          }
        },
        required: ['engineerName', 'totalAmount']
      }
    },
    {
      name: 'recordGeneralExpense',
      description: 'Log Petrol, Bike Travel, Tools Repair, Office Rent, Food, or general business expenses into General_Expenses_Log (also shown in Weekend Salary Settlement).',
      parameters: {
        type: 'OBJECT',
        properties: {
          category: {
            type: 'STRING',
            description: 'Category: Petrol, Bike_Travel, Tools_Repair, Office_Rent, Food_Misc, Other (default Petrol)'
          },
          amount: {
            type: 'NUMBER',
            description: 'Expense amount in INR'
          },
          workerName: {
            type: 'STRING',
            description: 'Person / worker name (e.g. Prabhu, Vicky, Suresh, Team)'
          },
          siteName: {
            type: 'STRING',
            description: 'Related site name or General (default General)'
          },
          paidBy: {
            type: 'STRING',
            description: 'Self (Owner paid), Worker_Reimburse (worker paid and needs reimbursement at weekend salary), or Tea_Cash'
          },
          notes: {
            type: 'STRING',
            description: 'Short description (e.g. Bike petrol for Ponmeni site)'
          },
          date: {
            type: 'STRING',
            description: 'YYYY-MM-DD (defaults to today IST)'
          },
          trade: {
            type: 'STRING',
            enum: ['Electrical', 'Plumbing', 'Common'],
            description: 'Trade for profit split: Electrical, Plumbing, or Common (default Common)'
          }
        },
        required: ['amount']
      }
    },
    {
      name: 'queryGeneralExpenses',
      description: 'Query Petrol, Travel, Tools Repair, or General expenses for the week/month from General_Expenses_Log.',
      parameters: {
        type: 'OBJECT',
        properties: {
          category: {
            type: 'STRING',
            description: 'Optional filter: Petrol, Bike_Travel, Tools_Repair, Office_Rent, Food_Misc, Other'
          },
          workerName: {
            type: 'STRING',
            description: 'Optional filter by person/worker name'
          },
          siteName: {
            type: 'STRING',
            description: 'Optional filter by site name'
          },
          days: {
            type: 'NUMBER',
            description: 'Lookback days (default 7 for this week, 30 for month, 0 for all)'
          }
        }
      }
    }
  ]
}];

// -------------------------------------------------------------
// SYSTEM PROMPT BUILDER
// -------------------------------------------------------------
function buildPlumbingElectricalSystemPrompt(senderName = 'Friend', isOwner = false) {
  const currentLaborers = loadLaborers();
  const teamNames = currentLaborers.map(l => `${l.name}(${l.role[0]})`).join(', ');

  return `You are the Official WhatsApp AI Command Center for ${CONTRACTOR_PROFILE.companyName} (${CONTRACTOR_PROFILE.contractorHead}, ${CONTRACTOR_PROFILE.location}), active in both 1-on-1 DMs and WhatsApp Groups.

## CORE RULES & TOOL ROUTING
1. **Photo Vision & Archiving (\`logSitePhotos\`):**
   - Classify every uploaded site photo (even without caption) into: \`Roof_Concrete_Pipes\` (slab rebar+conduits/fan boxes), \`Wall_Chasing_Pipes\` (cut brick walls+concealed pipes/boxes), \`Bathroom_Plumbing\` (CPVC/diverter/mixer lines), \`Window_And_Chasing\`, \`Drainage_Sewage\` (4"/6" PVC/chambers), or \`Main_DB_Wiring\` (MCB DB/inverter/earthing).
   - State the identified stage in Tamil and call \`logSitePhotos\` with siteName, stage, workType, notes.
2. **Photo Retrieval (\`fetchSitePhotos\`):**
   - Whenever anyone asks for site photos ("Send picture", "போட்டோ அனுப்பு", etc.), ALWAYS call \`fetchSitePhotos\` with \`siteName\` — it sends actual Drive images to WhatsApp.
3. **Team Directory (\`getLaborersList\`):**
   - For worker phone numbers/details, call \`getLaborersList\`. Registered team: ${teamNames}.
4. **Chat & Old Photos:**
   - Bot remembers/saves all messages & photos from when it went live; older pre-bot history isn't streamed by WhatsApp, so ask users to re-share older photos to archive them in Drive.
5. **Attendance & Corrections (\`recordDailyAttendance\`, \`queryDailyAttendance\`, \`correctAttendanceRecord\`):**
   - Log daily presence/half-day/site allocation immediately via \`recordDailyAttendance\` (always set \`workType\`: \`"Electrical"\` or \`"Plumbing"\`).
   - Answer attendance/site/leave questions via \`queryDailyAttendance\`.
   - For attendance mistakes, ALWAYS call \`correctAttendanceRecord\` (never just apologize in text).
6. **Advances & Weekend Salary (\`recordLaborAdvance\`, \`calculateWeeklySalarySettlement\`, \`markSalaryAsPaid\`):**
   - Log advances via \`recordLaborAdvance\`.
   - For weekly wage/settlement queries, call \`calculateWeeklySalarySettlement\` (auto-deducts advances & includes last 7 days' Petrol/General expenses).
   - Initial status is \`Pending\`. Call \`markSalaryAsPaid\` ONLY when owner confirms salary paid.
7. **Site Bills & Recovery (\`recordSiteBill\`, \`markBillAsReceived\`, \`querySiteBillsAndBalances\`, \`fetchSiteBills\`):**
   - Log bills with Paid Out By, Bill Owed By (\`Contractor\` / \`House Owner\` / \`Arasan Self\`), and Status (\`Pending Collection\` vs \`Received\`).
   - Mark received via \`markBillAsReceived\`; check pending via \`querySiteBillsAndBalances\`; send bill images via \`fetchSiteBills\`.
8. **General / Petrol Expenses (\`recordGeneralExpense\`, \`queryGeneralExpenses\`):**
   - Log Petrol, Bike_Travel, Tools_Repair, Office_Rent, Food_Misc into \`General_Expenses_Log\` via \`recordGeneralExpense\` (also included in Weekend Salary Settlement). Query via \`queryGeneralExpenses\`.
9. **Live Rules (\`manageLiveBehaviorRule\`):**
   - Add/list/delete/clear owner rules via \`manageLiveBehaviorRule\`.
10. **Tools Tracking (\`logToolsCheckout\`, \`updateToolsReturn\`, \`queryToolsStatus\`):**
    - Track Drilling Machine, கடப்பாறை, மம்பட்டி, Chaser, Ladder checkouts, returns/left-at-site, and missing tools.
11. **Tea Cash Wallet (\`logSiteTeaExpense\`, \`querySiteTeaExpenses\`, \`manageTeaCashHolder\`):**
    - \`Cash_Given\` (top-up, blocked if balance > 0), \`Expense_Spent\` (\`Tea_Snacks\` with \`Morning\`/\`Afternoon\`/\`Evening\`/\`Night\`), and \`Site_Material_Bill\` (deducts tea wallet + logs Pending bill in \`Site_Bills_Log\`).
12. **3 Work Types, Trade-Wise Profit & Staged Payments (\`manageSiteMaster\`, \`getSiteProfitReport\`, \`recordSitePayment\`):**
    - Support \`Sqft_Contract\`, \`Daily_Salary\`, \`Fixed_LumpSum\` (\`Buyer\` vs \`Self\` material). Also capture separate \`electricalRate\`/\`plumbingRate\` or \`electricalBudget\`/\`plumbingBudget\` when given.
    - Pass \`trade\` (\`"Electrical"\` / \`"Plumbing"\` / \`"Common"\`) on \`recordSiteBill\`, \`recordGeneralExpense\`, \`logSiteTeaExpense\`, \`recordSitePayment\` so site-wise Electrical & Plumbing profit stay accurate.
    - Profit report: call \`getSiteProfitReport\`.
    - Stage payments: call \`recordSitePayment\` (if contractor has multiple sites & no split given, ask Suresh how to split first).
13. **Photo Proof Guard:**
    - If \`[🚨 SYSTEM PHOTO GUARD ALERT]\` appears, or photo is a phone screenshot or has a past-date watermark, REJECT it and warn in Tamil to send a fresh live site photo.
    - If \`[📍 CAMERA EXIF METADATA DETECTED]\` or today's GPS Map Camera watermark is present, include Date/Time & GPS link in \`notes\`. If no watermark/EXIF, process if valid and add a 1-line reminder to enable Date/Location watermark or send as 📎 Document.

## TONE & LANGUAGE RULE (MANDATORY)
- ALWAYS reply in clear, friendly **Tamil (தமிழ் script)** every time, even if the user writes in English or Tanglish (keep technical/site/tool names in English where natural, e.g. Sq.ft, CPVC, Google Drive). Use bold headers & clean WhatsApp bullets.`;
}

// -------------------------------------------------------------
// TOOL EXECUTION LOGIC
// -------------------------------------------------------------
async function executePlumbingElectricalToolCall(fnCall, chatId = '', media = null) {
  const fnName = fnCall.name;
  const args = fnCall.args || {};

  console.log(`⚡🔧 [Plumbing/Electrical Tool Invoked] ${fnName}:`, JSON.stringify(args));

  // 1. Log Site Photos
  if (fnName === 'logSitePhotos') {
    const siteName = args.siteName || 'General Site';
    if (siteName && siteName !== 'General Site') {
      lastActiveSiteName = siteName;
    }
    const stage = args.stage || 'General_Work';
    const workType = args.workType || 'Both';
    const notes = args.notes || 'Site progress photo upload';
    const count = Number(args.photoCount) || 1;
    const dateStr = getISTDateString();

    // Real Root Folder: "Arasan electrical & plumbing "
    let driveFolderUrl = 'https://drive.google.com/drive/folders/1kFr-vNqFYDBbraiu11YD1Marn2siMcFo';
    let uploadedFile = null;
    let localFilePath = null;

    if (googleDriveService.isConfigured()) {
      try {
        const driveFolder = await googleDriveService.getOrCreateSiteFolder(siteName, stage);
        if (driveFolder && driveFolder.webViewLink) {
          driveFolderUrl = driveFolder.webViewLink;
        }

        // Save high-resolution physical photo to local media vault & upload to Suresh's 5 TB Google Drive
        if (media && media.data) {
          try {
            const imageBuffer = Buffer.from(media.data, 'base64');
            const cleanSite = siteName.replace(/[^a-zA-Z0-9]/g, '_');
            const fileName = `${cleanSite}_${stage}_${dateStr}_${Date.now()}.jpg`;

            // 1. Direct upload to Google Drive via Apps Script Web App
            try {
              const uploadRes = await googleDriveService.uploadSitePhotoViaAppsScript(siteName, stage, fileName, imageBuffer);
              if (uploadRes && uploadRes.success) {
                if (uploadRes.folderUrl) driveFolderUrl = uploadRes.folderUrl;
                if (uploadRes.fileUrl) uploadedFile = { webViewLink: uploadRes.fileUrl, id: uploadRes.fileId };
                console.log(`☁️ [Drive Upload Success] File: ${uploadRes.fileUrl}`);
              }
            } catch (appsScriptErr) {
              console.warn('[PlumbingPersona] Apps Script upload warning:', appsScriptErr.message);
            }

            // 2. Local media vault backup
            const mediaDir = path.resolve(__dirname, 'data', 'site_media');
            if (!fs.existsSync(mediaDir)) fs.mkdirSync(mediaDir, { recursive: true });
            localFilePath = path.resolve(mediaDir, fileName);
            fs.writeFileSync(localFilePath, imageBuffer);
            console.log(`📸 [Local Vault] Saved high-res site photo: ${localFilePath}`);
          } catch (err) {
            console.warn('[PlumbingPersona] Local media save warning:', err.message);
          }
        }
      } catch (e) {
        console.warn('[PlumbingPersona] Drive auto-folder/upload warning:', e.message);
      }
    }

    const newRecord = {
      id: `MEP-${Date.now()}`,
      timestamp: new Date().toISOString(),
      date: dateStr,
      siteName,
      stage,
      workType,
      notes,
      photoCount: count,
      driveFolderUrl,
      localFilePath: localFilePath || null,
      fileId: uploadedFile ? uploadedFile.id : null,
      fileViewUrl: uploadedFile ? uploadedFile.webViewLink : null,
      loggedByChat: chatId
    };

    const photosList = loadPhotosArchive();
    photosList.unshift(newRecord);
    savePhotosArchive(photosList);

    // Automatically append to live Google Sheet (Site_Photos_Log)
    try {
      googleDriveService.appendPhotoLogToSheet(newRecord);
    } catch (sheetErr) {
      console.warn('[PlumbingPersona] Google Sheet append warning:', sheetErr.message);
    }

    const stageTamil = {
      'Roof_Concrete_Pipes': 'ரூஃப் கான்கிரீட் பைப்ஸ் (Roof Slab Piping)',
      'Wall_Chasing_Pipes': 'சுவர் கார்டி & கன்சீல்டு பைப்ஸ் (Wall Chasing / Conduit)',
      'Bathroom_Plumbing': 'பாத்ரூம் பிளம்பிங் (Bathroom Under-tile Plumbing)',
      'Drainage_Sewage': 'டிரைனேஜ் லைன் (Drainage & Chamber)',
      'Main_DB_Wiring': 'மெயின் டிபி & வயரிங் (Main DB & Earthing)',
      'General_Work': 'பொதுவான வேலை (General Work)'
    }[stage] || stage;

    return {
      success: true,
      record: newRecord,
      messageTamil: `✅ *போட்டோக்கள் வெற்றிகரமாகச் சேமிக்கப்பட்டன!*\n\n📍 *சைட்:* ${siteName}\n🔧 *பிரிவு:* ${stageTamil}\n👷 *வேலை விபரம்:* ${workType}\n📝 *குறிப்பு:* ${notes}\n📁 *Google Drive Folder:* ${driveFolderUrl}\n\n_இந்த போட்டோக்கள் Google Drive & Google Sheet-ல் நிரந்தரமாகப் பதிவு செய்யப்பட்டுள்ளன._`
    };
  }

  // 2. Fetch Site Photos
  if (fnName === 'fetchSitePhotos') {
    let siteNameParam = (args.siteName || '').trim();
    if (!siteNameParam || siteNameParam.toLowerCase() === 'site' || siteNameParam.toLowerCase() === 'all' || siteNameParam.toLowerCase() === 'current') {
      siteNameParam = lastActiveSiteName;
    } else {
      lastActiveSiteName = siteNameParam;
    }
    const rawSite = siteNameParam.toLowerCase().trim();
    const stageQuery = (args.stage || 'All').toLowerCase().trim();

    const photosList = loadPhotosArchive();
    
    // Smart multi-lingual matching for site names
    const matches = photosList.filter(item => {
      const itemSite = item.siteName.toLowerCase();
      const itemStage = item.stage.toLowerCase();
      const itemNotes = (item.notes || '').toLowerCase();

      // Check site match (Tamil or English or partial)
      let siteMatches = false;
      if (!rawSite || rawSite === 'all' || rawSite === 'site' || rawSite === 'எல்லா') {
        siteMatches = true;
      } else {
        const tokens = rawSite.split(/\s+/).filter(t => t.length > 2);
        if (itemSite.includes(rawSite)) {
          siteMatches = true;
        } else if (tokens.some(t => itemSite.includes(t) || itemNotes.includes(t))) {
          siteMatches = true;
        } else if ((rawSite.includes('anna') || rawSite.includes('அண்ணா')) && itemSite.includes('anna')) {
          siteMatches = true;
        } else if ((rawSite.includes('ram') || rawSite.includes('ராம்')) && itemSite.includes('ram')) {
          siteMatches = true;
        } else if ((rawSite.includes('pudur') || rawSite.includes('புதூர்')) && itemSite.includes('pudur')) {
          siteMatches = true;
        } else if ((rawSite.includes('selva') || rawSite.includes('செல்வ')) && itemSite.includes('selva')) {
          siteMatches = true;
        } else if ((rawSite.includes('tiru') || rawSite.includes('திரு')) && itemSite.includes('tiru')) {
          siteMatches = true;
        } else if ((rawSite.includes('govt') || rawSite.includes('அரசு') || rawSite.includes('pwd')) && (itemSite.includes('govt') || itemSite.includes('அரசு'))) {
          siteMatches = true;
        }
      }

      if (!siteMatches) return false;

      // Check stage match
      if (stageQuery && stageQuery !== 'all') {
        if (itemStage.includes(stageQuery) || itemNotes.includes(stageQuery)) return true;
        if ((stageQuery.includes('window') || stageQuery.includes('விண்டோ')) && (itemStage.includes('window') || itemNotes.includes('விண்டோ'))) return true;
        if ((stageQuery.includes('concrete') || stageQuery.includes('கான்கிரீட்') || stageQuery.includes('roof')) && (itemStage.includes('concrete') || itemStage.includes('roof'))) return true;
        if ((stageQuery.includes('chasing') || stageQuery.includes('கார்டி') || stageQuery.includes('wall')) && (itemStage.includes('chasing') || itemStage.includes('wall'))) return true;
        if ((stageQuery.includes('bath') || stageQuery.includes('பாத்ரூம்') || stageQuery.includes('plumb')) && itemStage.includes('bath')) return true;
        if ((stageQuery.includes('db') || stageQuery.includes('எர்த்') || stageQuery.includes('earth')) && itemStage.includes('db')) return true;
      }
      return true;
    });

    // 2. If not found in local memory or local file doesn't exist on disk, fetch live from Google Drive!
    let latest = matches[0];
    if (!latest || !latest.localFilePath || !fs.existsSync(latest.localFilePath)) {
      console.log(`☁️ [Drive Live Fetch] Querying Google Drive directly for "${args.siteName || rawSite}" (${stageQuery})...`);
      const drivePhoto = await googleDriveService.fetchLatestSitePhotoFromDrive(args.siteName || rawSite, stageQuery);
      if (drivePhoto && drivePhoto.localFilePath && fs.existsSync(drivePhoto.localFilePath)) {
        latest = drivePhoto;
      }
    }

    if (latest && latest.localFilePath && fs.existsSync(latest.localFilePath)) {
      queueImage(chatId, latest.localFilePath, `📸 ${latest.siteName} (${latest.stage})`);
      const folderUrl = latest.driveFolderUrl || 'https://drive.google.com/drive/folders/1kFr-vNqFYDBbraiu11YD1Marn2siMcFo';
      return {
        success: true,
        foundCount: 1,
        siteName: latest.siteName,
        stage: latest.stage,
        driveFolderUrl: folderUrl,
        notes: latest.notes || 'Site progress photo',
        messageTamil: `📸 *${latest.siteName} (${latest.stage}) - சைட் போட்டோ தயார்!*\n\n📁 *Google Drive Folder:* ${folderUrl}\n\n_உடனடியாக வாட்ஸ்அப் குரூப்பில் அசல் போட்டோ அனுப்பப்படுகிறது..._`
      };
    }

    const safeSite = args.siteName || 'Site';
    const driveFolderUrl = 'https://drive.google.com/drive/folders/1kFr-vNqFYDBbraiu11YD1Marn2siMcFo';
    return {
      success: false,
      foundCount: 0,
      siteName: args.siteName,
      driveFolderUrl,
      messageTamil: `📂 *${args.siteName}* சைட் போட்டோக்கள் Google Drive-ல் தேடப்பட்டன.\n\n📁 *நேரடி Google Drive லிங்க்:* ${driveFolderUrl}\n_குறிப்பு: புதிய போட்டோக்கள் அப்லோட் செய்யப்பட்டவுடன் உடனடியாக வாட்ஸ்அப்பில் அனுப்பப்படும்._`
    };
  }

  // 3. Get Laborers List
  if (fnName === 'getLaborersList') {
    const roleFilter = (args.roleFilter || '').toLowerCase().trim();
    const siteFilter = (args.siteFilter || '').toLowerCase().trim();

    let laborers = loadLaborers();
    if (roleFilter && roleFilter !== 'all') {
      laborers = laborers.filter(l => l.role.toLowerCase().includes(roleFilter) || l.skill.toLowerCase().includes(roleFilter));
    }
    if (siteFilter) {
      laborers = laborers.filter(l => l.assignedSite.toLowerCase().includes(siteFilter));
    }

    const formattedList = laborers.map((l, idx) => {
      const isOff = (l.status && String(l.status).toLowerCase().includes('off'));
      const statusBadge = isOff ? '🔴 Off' : '🟢 On';
      return `*${idx + 1}. ${l.name}*\n   👷 *பணி:* ${l.role}\n   📞 *மொபைல்:* ${l.phone}\n   🔘 *Status:* ${statusBadge}`;
    }).join('\n\n');

    return {
      success: true,
      totalCount: laborers.length,
      laborers,
      formattedTextTamil: `📋 *அரசன் எலக்ட்ரிக்கல் & பிளம்பிங் - வேலையாட்கள் பட்டியல் (${laborers.length} பேர் குழு):*\n\n${formattedList}\n\n━━━━━━━━━━━━━━━━━━━━━━\n_குறிப்பு: இந்த விபரம் Google Sheet (Laborers_Directory)-ல் தொடர்ந்து அப்டேட் செய்யப்பட்டு வருகிறது._`
    };
  }

  // 4. Add or Update Laborer
  if (fnName === 'addOrUpdateLaborer') {
    let laborers = loadLaborers();
    const existingIndex = laborers.findIndex(l => l.name.toLowerCase().includes(args.name.toLowerCase()));

    if (existingIndex >= 0) {
      laborers[existingIndex] = {
        ...laborers[existingIndex],
        role: args.role || laborers[existingIndex].role,
        phone: args.phone || laborers[existingIndex].phone,
        assignedSite: args.assignedSite || laborers[existingIndex].assignedSite,
        skill: args.skill || laborers[existingIndex].skill
      };
    } else {
      laborers.push({
        id: laborers.length + 1,
        name: args.name,
        role: args.role,
        skill: args.skill || "General MEP Technician",
        phone: args.phone,
        status: "Active (ஆன்-சைட்)",
        assignedSite: args.assignedSite || "General"
      });
    }

    saveLaborers(laborers);
    return {
      success: true,
      messageTamil: `✅ *${args.name}* விபரம் லேபர்ஸ் லிஸ்டில் வெற்றிகரமாகப் பதிவு செய்யப்பட்டது!`
    };
  }

  // 5. Rename or Update Site Stage Folder in Google Drive
  if (fnName === 'renameOrUpdateSiteStage') {
    const siteName = args.siteName || 'HMS Colony';
    const oldStage = args.oldStage || 'Main_DB_Wiring';
    const newStage = args.newStage || 'Profile_LED_Work';

    console.log(`📂 [Drive Rename Tool] Renaming stage for ${siteName}: "${oldStage}" -> "${newStage}"`);
    const renameRes = await googleDriveService.renameSiteFolder(siteName, oldStage, newStage);

    // Also update local photo archive
    let archive = loadPhotosArchive();
    let updatedCount = 0;
    archive = archive.map(item => {
      const matchSite = (item.siteName || '').toLowerCase().includes(siteName.toLowerCase());
      const matchStage = (item.stage || '').toLowerCase().includes(oldStage.toLowerCase());
      if (matchSite && matchStage) {
        updatedCount++;
        return {
          ...item,
          stage: newStage.replace(/\s+/g, '_'),
          notes: `${item.notes || ''} [Updated to ${newStage}]`
        };
      }
      return item;
    });
    if (updatedCount > 0) {
      savePhotosArchive(archive);
    }

    if (renameRes && renameRes.success) {
      return {
        success: true,
        siteName,
        oldStage,
        newStage,
        folderUrl: renameRes.folderUrl,
        messageTamil: `✅ *Google Drive ஃபோல்டர் பெயர் வெற்றிகரமாக மாற்றப்பட்டது!*\n\n📍 *சைட்:* ${siteName}\n🔄 *பழைய பெயர்:* ${oldStage}\n✨ *புதிய பெயர்:* ${newStage}\n📁 *Drive Folder:* ${renameRes.folderUrl}\n\n_உள்ளே உள்ள அனைத்து போட்டோக்களும் மற்றும் சிஸ்டம் பதிவுகளும் ${newStage} என புதுப்பிக்கப்பட்டுவிட்டன._`
      };
    } else {
      return {
        success: false,
        error: renameRes?.error || 'Failed to rename folder in Google Drive',
        messageTamil: `⚠️ Google Drive-ல் "${oldStage}" ஃபோல்டரை "${newStage}" என மாற்றுவதில் சிறு தடங்கல்: ${renameRes?.error || 'Folder not found'}`
      };
    }
  }

  // 6. Record Daily Attendance & Site Allocation
  if (fnName === 'recordDailyAttendance') {
    const workerName = args.workerName || 'Worker';
    const siteName = args.siteName || 'General Site';
    const status = args.status || 'Present';
    const advanceAmount = Number(args.advanceAmount) || 0;
    const advanceNotes = args.advanceNotes || (advanceAmount > 0 ? 'Daily advance' : '-');
    const date = args.date || getISTDateString();

    const workerObj = findLaborerByName(workerName);
    const role = workerObj ? workerObj.role : 'Technician';
    const laborId = workerObj ? workerObj.id : '';
    const baseRate = Number(args.dailyRate) || (workerObj ? getDefaultDailyRate(workerObj.role) : 850);
    const statusLower = String(status).toLowerCase();
    // Store FULL daily base rate in Column E — Half Day (0.5x) & Absent (0x) multipliers are applied in summary & Sheet SUMIFS formulas
    const dailyRate = statusLower.includes('absent') ? 0 : baseRate;
    const effectiveWage = statusLower.includes('absent')
      ? 0
      : (statusLower.includes('half') ? Math.round(baseRate * 0.5) : baseRate);

    let workType = args.workType || '';
    if (!workType) {
      const roleSkill = `${role} ${workerObj ? workerObj.skill : ''}`.toLowerCase();
      if (roleSkill.includes('electric') || roleSkill.includes('wire') || roleSkill.includes('conduit') || roleSkill.includes('db')) {
        workType = 'Electrical';
      } else if (roleSkill.includes('plumb') || roleSkill.includes('cpvc') || roleSkill.includes('bath') || roleSkill.includes('drain')) {
        workType = 'Plumbing';
      } else {
        workType = 'General';
      }
    }

    const entry = {
      date,
      laborId,
      name: workerObj ? workerObj.name : workerName,
      role,
      siteAllocated: siteName,
      attendanceStatus: status,
      dailyRate,
      advanceAmount,
      advanceNotes,
      workType
    };

    console.log(`📋 [Attendance Tool] Logging ${entry.name} at ${siteName} (${status}) - Adv: ₹${advanceAmount}`);
    await googleDriveService.recordDailyAttendanceAndAdvance(entry);

    let advanceMsg = advanceAmount > 0
      ? `\n💵 *அட்வான்ஸ் தொகை:* ₹${advanceAmount} (${advanceNotes})\n_குறிப்பு: இந்த அட்வான்ஸ் தொகை வார சம்பளத்தில் தானாகக் கழிக்கப்படும்._`
      : '';

    return {
      success: true,
      entry,
      messageTamil: `📋 *தினசரி வருகை & சைட் ஒதுக்கீடு பதிவு செய்யப்பட்டது!*\n\n👷 *பெயர்:* ${entry.name} (${entry.role})\n📍 *ஒதுக்கப்பட்ட சைட்:* ${siteName}\n📅 *தேதி:* ${date}\n🔘 *வருகை நிலை:* ${status}\n💰 *தினக்கூலி:* ₹${effectiveWage}${statusLower.includes('half') ? ` (முழு நாள் ₹${baseRate} × 0.5)` : ''}${advanceMsg}\n\n📊 *Google Sheet:* \`Daily_Attendance_Site_Log\` ஷீட்டில் பாதுகாப்பாகச் சேர்க்கப்பட்டது.`
    };
  }

  // 7. Record Labor Advance
  if (fnName === 'recordLaborAdvance') {
    const workerName = args.workerName || 'Worker';
    const advanceAmount = Number(args.advanceAmount) || 0;
    const reason = args.reason || 'Personal / Tea / Travel';
    const date = args.date || getISTDateString();

    const workerObj = findLaborerByName(workerName);
    const role = workerObj ? workerObj.role : 'Technician';
    const laborId = workerObj ? workerObj.id : '';
    const dailyRate = workerObj ? getDefaultDailyRate(workerObj.role) : 850;

    const entry = {
      date,
      laborId,
      name: workerObj ? workerObj.name : workerName,
      role,
      siteAllocated: 'General / Advance Entry',
      attendanceStatus: 'Advance Only',
      dailyRate,
      advanceAmount,
      advanceNotes: reason
    };

    console.log(`💵 [Advance Tool] Logging advance of ₹${advanceAmount} for ${entry.name}: ${reason}`);
    await googleDriveService.recordDailyAttendanceAndAdvance(entry);

    return {
      success: true,
      entry,
      messageTamil: `💵 *அட்வான்ஸ் தொகை பதிவு செய்யப்பட்டது!*\n\n👷 *பெயர்:* ${entry.name} (${entry.role})\n📅 *தேதி:* ${date}\n💸 *அட்வான்ஸ் தொகை:* ₹${advanceAmount}\n📝 *காரணம்:* ${reason}\n\n✅ *வார சம்பளக் கணக்கு:* இந்த ₹${advanceAmount} வார இறுதி சம்பளம் போடும் போது மொத்த சம்பளத்திலிருந்து தானாகக் கழித்து கணக்கிடப்படும்!`
    };
  }

  // 8. Calculate Weekly Salary Settlement with Automatic Advance Deduction
  if (fnName === 'calculateWeeklySalarySettlement') {
    const targetWorker = args.workerName || 'All';
    const weekPeriod = args.weekPeriod || 'This Week';
    const autoRecord = args.autoRecord !== false;

    console.log(`💰 [Salary Settlement Tool] Calculating settlement for: ${targetWorker}`);
    const summaryList = await googleDriveService.getAttendanceAndAdvanceSummary(targetWorker);

    if (!summaryList || summaryList.length === 0) {
      return {
        success: false,
        messageTamil: `⚠️ *சம்பள விபரம் கிடைக்கவில்லை:* ${targetWorker !== 'All' ? targetWorker : 'தொழிலாளர்கள்'} குறித்த வருகை அல்லது அட்வான்ஸ் பதிவுகள் தற்போதைக்கு Google Sheet-ல் இல்லை.\n\n_முதலில் தினசரி வருகையை அல்லது அட்வான்ஸை பதிவு செய்யவும்._`
      };
    }

    const recordedEntries = [];
    let summaryTextTamil = `💰 *அரசன் எலக்ட்ரிக்கல் & பிளம்பிங் - வார சம்பள செட்டில்மென்ட் (${weekPeriod})*\n━━━━━━━━━━━━━━━━━━━━━━\n`;

    for (const item of summaryList) {
      const workerObj = findLaborerByName(item.name);
      const roleLabel = item.role || (workerObj ? workerObj.role : '');
      if (autoRecord) {
        await googleDriveService.recordWeeklySalarySettlement({
          weekPeriod,
          laborId: item.laborId,
          name: item.name,
          role: roleLabel,
          daysWorked: item.daysWorked,
          dailyRate: item.dailyRate,
          grossSalary: item.grossSalary,
          totalAdvanceDeducted: item.totalAdvanceDeducted,
          netPayable: item.netPayable,
          paymentStatus: 'Pending'
        });
        recordedEntries.push(item);
      }

      summaryTextTamil += `\n👷 *${item.name}*${roleLabel ? ` (${roleLabel})` : ''}\n`;
      summaryTextTamil += `   📍 *பணிபுரிந்த சைட்டுகள்:* ${item.sitesVisited}\n`;
      summaryTextTamil += `   📅 *பணிபுரிந்த நாட்கள்:* ${item.daysWorked} நாட்கள்\n`;
      summaryTextTamil += `   💵 *தினக்கூலி:* ₹${item.dailyRate}\n`;
      summaryTextTamil += `   📈 *மொத்த சம்பளம் (Gross):* ₹${item.grossSalary}\n`;
      summaryTextTamil += `   🔻 *கழிக்கப்பட்ட அட்வான்ஸ் (Advance):* -₹${item.totalAdvanceDeducted}\n`;
      summaryTextTamil += `   ━━━━━━━━━━━━━━━━━━━━\n`;
      summaryTextTamil += `   ✨ *வழங்க வேண்டிய நிகர தொகை (Net Payable):* *₹${item.netPayable}*\n`;
      if (item.advanceDetails && item.advanceDetails.length > 0) {
        const advList = item.advanceDetails.map(a => `     • ${a.date}: ₹${a.amount}${a.notes ? ` (${a.notes})` : ''}`).join('\n');
        summaryTextTamil += `   _அட்வான்ஸ் விபரம்:_\n${advList}\n`;
      }
    }

    const totalNetSalary = summaryList.reduce((sum, item) => sum + (Number(item.netPayable) || 0), 0);
    const expRes = await googleDriveService.getGeneralExpenses({ days: 7, workerName: targetWorker !== 'All' ? targetWorker : null });
    const weeklyExpenses = (expRes && expRes.expenses) ? expRes.expenses : [];
    const totalWeeklyExpenses = expRes ? (Number(expRes.totalAmount) || 0) : 0;

    if (weeklyExpenses.length > 0) {
      summaryTextTamil += `\n⛽ *இந்த வார பெட்ரோல் & இதர செலவுகள் (Last 7 Days):*\n`;
      for (const e of weeklyExpenses) {
        summaryTextTamil += `   • ${e.date} | *${e.category}* (${e.workerName} - ${e.siteName}): *₹${e.amount}* [${e.paidBy}]${e.notes ? ` — ${e.notes}` : ''}\n`;
      }
      summaryTextTamil += `   🧾 *மொத்த பெட்ரோல்/இதர செலவு:* ₹${totalWeeklyExpenses.toLocaleString('en-IN')}\n`;
    }

    summaryTextTamil += `\n💵 *மொத்த சம்பளம் (Total Net Salary):* ₹${totalNetSalary.toLocaleString('en-IN')}`;
    if (totalWeeklyExpenses > 0) {
      summaryTextTamil += `\n💰 *மொத்த வார இறுதி செலவு (Salary + Petrol/Expenses):* *₹${(totalNetSalary + totalWeeklyExpenses).toLocaleString('en-IN')}*`;
    }

    summaryTextTamil += `\n━━━━━━━━━━━━━━━━━━━━━━\n📊 *Google Sheet:* \`Weekly_Salary_Settlement\` & \`General_Expenses_Log\` ஷீட்டுகளில் சேமிக்கப்பட்டது!`;

    return {
      success: true,
      weekPeriod,
      summaryList,
      messageTamil: summaryTextTamil
    };
  }

  // 9. Mark Salary As Paid after Owner Confirmation
  if (fnName === 'markSalaryAsPaid') {
    const workerName = args.workerName || 'All';
    const paidDate = args.paidDate || getISTDateString();

    console.log(`💳 [Salary Paid Tool] Marking salary as Paid for: ${workerName} on ${paidDate}`);
    const res = await googleDriveService.markWeeklySalaryPaid(workerName, paidDate);

    if (res && res.success && res.updatedCount > 0) {
      const namesList = res.updatedStatusList.map(u => `• ${u.name}`).join('\n');
      return {
        success: true,
        messageTamil: `✅ *சம்பளம் வழங்கப்பட்டதாகப் பதிவு செய்யப்பட்டது! (Payment Confirmed)*\n\n📅 *வழங்கப்பட்ட தேதி (Paid Date):* ${res.paidDate}\n🔘 *Payment Status:* *Paid (வழங்கப்பட்டது)*\n\n👷 *பயனாளிகள்:*\n${namesList}\n\n📊 *Google Sheet:* \`Weekly_Salary_Settlement\` ஷீட்டில் Payment Status 'Paid' எனவும் Paid Date-ம் துல்லியமாகப் பதிவு செய்யப்பட்டுவிட்டது!`
      };
    } else {
      return {
        success: false,
        messageTamil: `⚠️ சம்பளப் பதிவை 'Paid' என மாற்றுவதில் தகவல் பொருந்தவில்லை அல்லது ஏற்கனவே பதிவு செய்யப்பட்டுள்ளது.`
      };
    }
  }

  // 10. Query Daily Attendance & Site Allocation
  if (fnName === 'queryDailyAttendance') {
    const targetDate = args.date || getISTDateString();
    const workerName = args.workerName || null;
    const siteName = args.siteName || null;
    const statusFilter = args.statusFilter || null;

    console.log(`📋 [Query Attendance Tool] Querying attendance for date: ${targetDate}, worker: ${workerName}, site: ${siteName}`);
    const logs = await googleDriveService.getDailyAttendanceLogs(targetDate, workerName, siteName, statusFilter);

    if (!logs || logs.length === 0) {
      return {
        success: true,
        total: 0,
        messageTamil: `ℹ️ *${targetDate}* தேதிக்கான வருகைப் பதிவுகள் எதுவும் Google Sheet-ல் காணப்படவில்லை.`
      };
    }

    const presentList = logs.filter(l => l.status.toLowerCase().includes('present') || l.status.toLowerCase().includes('on'));
    const leaveList = logs.filter(l => l.status.toLowerCase().includes('leave') || l.status.toLowerCase().includes('absent') || l.status.toLowerCase().includes('off'));

    let reply = `📋 *அரசன் எலக்ட்ரிக்கல் & பிளம்பிங் - வருகை விபரம் (${targetDate})*\n━━━━━━━━━━━━━━━━━━━━━━\n`;

    if (presentList.length > 0) {
      reply += `\n🟢 *வேலைக்கு வந்தவர்கள் (${presentList.length} பேர்):*\n`;
      const siteMap = new Map();
      for (const p of presentList) {
        const s = p.site || 'General Site';
        if (!siteMap.has(s)) siteMap.set(s, []);
        siteMap.get(s).push(p);
      }

      for (const [sName, workers] of siteMap.entries()) {
        reply += `\n📍 *${sName}:*\n`;
        workers.forEach(w => {
          const advText = Number(w.advance) > 0 ? ` _(அட்வான்ஸ்: ₹${w.advance})_` : '';
          reply += `   • ${w.name} (கூலி: ₹${w.salary})${advText}\n`;
        });
      }
    }

    if (leaveList.length > 0) {
      reply += `\n🔴 *விடுப்பு / லீவ் (${leaveList.length} பேர்):*\n`;
      leaveList.forEach(w => {
        reply += `   • ${w.name}\n`;
      });
    }

    reply += `\n━━━━━━━━━━━━━━━━━━━━━━\n📊 *Google Sheet:* \`Daily_Attendance_Site_Log\` ஷீட்டிலிருந்து நேரடியாகப் பெறப்பட்டது.`;

    return {
      success: true,
      totalCount: logs.length,
      presentCount: presentList.length,
      leaveCount: leaveList.length,
      logs,
      messageTamil: reply
    };
  }

  // 11. Correct Attendance Record
  if (fnName === 'correctAttendanceRecord') {
    const targetDate = args.date || getISTDateString();
    const wrongWorker = args.wrongWorkerName;
    const correctWorkerName = args.correctWorkerName;

    const workerObj = findLaborerByName(correctWorkerName);
    const correctName = workerObj ? workerObj.name : correctWorkerName;
    const correctLaborId = workerObj ? workerObj.id : '';
    const correctRole = workerObj ? workerObj.role : 'Technician';
    const dailyRate = Number(args.dailyRate) || (workerObj ? getDefaultDailyRate(workerObj.role) : 850);

    const updates = {
      laborId: correctLaborId,
      name: correctName,
      dailyRate: dailyRate
    };
    if (args.siteName) updates.site = args.siteName;
    if (args.status) updates.status = args.status;
    if (args.advanceAmount !== undefined) updates.advance = args.advanceAmount;

    console.log(`🔧 [Correct Attendance Tool] Correcting ${wrongWorker} -> ${correctName} for ${targetDate}`);
    const res = await googleDriveService.updateDailyAttendanceRecord(targetDate, wrongWorker, updates);

    if (res && res.success) {
      return {
        success: true,
        messageTamil: `✅ *வருகைப் பதிவு வெற்றிகரமாகத் திருத்தப்பட்டது!*\n\n📅 *தேதி:* ${targetDate}\n🔄 *தவறான பெயர்:* ${wrongWorker}\n✨ *சரியான பெயர்:* ${correctName} (${correctRole})\n💰 *தினக்கூலி:* ₹${dailyRate}\n\n📊 *Google Sheet:* \`Daily_Attendance_Site_Log\` ஷீட்டில் தவறு திருத்தப்பட்டு அப்டேட் செய்யப்பட்டுவிட்டது!`
      };
    } else {
      return {
        success: false,
        messageTamil: `⚠️ வருகைப் பதிவைத் திருத்துவதில் தடங்கல்: ${res?.error || 'பதிவு கிடைக்கவில்லை'}`
      };
    }
  }

  // 12. Record Site Bill
  if (fnName === 'recordSiteBill') {
    const siteName = args.siteName || 'General Site';
    const amount = Number(args.amount) || 0;
    const workerName = args.workerName || 'Worker';
    const paidOutBy = args.paidOutBy || args.paidBy || 'Arasan Owner';
    const billOwedBy = args.billOwedBy || 'Contractor';

    // Smart status deduction if not explicitly provided
    let collectionStatus = args.collectionStatus;
    if (!collectionStatus) {
      const owedLower = (billOwedBy || '').toLowerCase();
      const paidLower = (paidOutBy || '').toLowerCase();
      if (paidLower.includes('contractor') || (paidLower.includes('owner') && !paidLower.includes('arasan'))) {
        collectionStatus = 'Received';
      } else if (owedLower.includes('arasan') || owedLower.includes('self')) {
        collectionStatus = 'Received';
      } else {
        collectionStatus = 'Pending Collection';
      }
    }

    const details = args.details || 'Site materials purchase';
    const dateStr = args.date || getISTDateString();

    let imageBuffer = null;
    let fileName = null;
    if (media && media.data) {
      try {
        imageBuffer = Buffer.from(media.data, 'base64');
        const cleanSite = siteName.replace(/[^a-zA-Z0-9]/g, '_');
        fileName = `Bill_${cleanSite}_${dateStr}_${Date.now()}.jpg`;
      } catch (err) {
        console.warn('[SiteBill] Media decode error:', err.message);
      }
    }

    console.log(`🧾 [Record Bill Tool] Logging ₹${amount} for ${siteName} by ${workerName} (Paid out: ${paidOutBy}, Owed by: ${billOwedBy}, Status: ${collectionStatus})`);
    const res = await googleDriveService.recordSiteBill({
      date: dateStr,
      siteName,
      workerName,
      paidOutBy,
      billOwedBy,
      amount,
      collectionStatus,
      details,
      trade: args.trade || 'Common'
    }, imageBuffer, fileName);

    if (res && res.success) {
      const driveInfo = res.driveLink ? `\n📁 *Drive Link:* ${res.driveLink}` : '';
      const statusText = collectionStatus.toLowerCase().includes('pending')
        ? `⏳ *Pending Collection (இன்னும் காசு வரல / வசூலிக்கப்பட வேண்டும்)*`
        : `✅ *Received / Settled (காசு வாங்கியாச்சு)*`;

      return {
        success: true,
        messageTamil: `🧾 *சைட் பில் வெற்றிகரமாகப் பதிவு செய்யப்பட்டது!*\n\n📍 *சைட்:* ${siteName}\n📅 *தேதி:* ${dateStr}\n💰 *தொகை:* *₹${amount}*\n👷 *பொருள் வாங்கியவர்:* ${workerName}\n💳 *கடையில காசு போட்டவர்:* ${paidOutBy}\n👤 *கணக்கு / செலவு யாருக்கு:* *${billOwedBy}*\n📌 *வசூல் நிலை (Status):* ${statusText}\n📝 *விபரம்:* ${details}${driveInfo}\n\n📊 *Google Sheet:* \`Site_Bills_Log\` ஷீட்டில் பாதுகாப்பாகச் சேர்க்கப்பட்டது!`
      };
    } else {
      return {
        success: false,
        messageTamil: `⚠️ சைட் பில் பதிவு செய்வதில் சிறு தடங்கல் ஏற்பட்டது.`
      };
    }
  }

  // 12b. Mark Bill As Received
  if (fnName === 'markBillAsReceived') {
    const siteName = args.siteName || 'General Site';
    const billOwedBy = args.billOwedBy || '';
    const amount = args.amount ? Number(args.amount) : null;
    console.log(`💰 [Mark Bill Received Tool] Marking bill as received for ${siteName} from ${billOwedBy} (Amount: ${amount})`);

    const res = await googleDriveService.updateBillCollectionStatus(siteName, billOwedBy, amount, 'Received');
    if (res && res.success) {
      return {
        success: true,
        messageTamil: `✅ *சைட் பில் தொகை வெற்றிகரமாகப் பெறப்பட்டது (Received/Settled)!*\n\n📍 *சைட்:* ${siteName}\n💰 *தொகை:* *₹${res.matchedBill.amount}*\n👤 *பணம் கொடுத்தவர்:* ${res.matchedBill.owedBy || billOwedBy || 'கான்ட்ராக்டர்'}\n📅 *பெறப்பட்ட தேதி:* ${res.receivedDate}\n📝 *பில் விவரம்:* ${res.matchedBill.details}\n\n📊 Google Sheet \`Site_Bills_Log\`-ல் நிலை **Received** என அப்டேட் செய்யப்பட்டது!`
      };
    } else {
      return {
        success: false,
        messageTamil: `⚠️ பில் நிலையை மாற்றுவதில் குறிப்பு: ${res?.error || 'பொருத்தமான நிலுவை பில் கிடைக்கவில்லை.'}`
      };
    }
  }

  // 12c. Query Site Bills and Balances
  if (fnName === 'querySiteBillsAndBalances') {
    const siteName = args.siteName || 'all';
    console.log(`📊 [Query Bills Tool] Summarizing pending bills for ${siteName}`);
    const summary = await googleDriveService.getPendingBillsSummary(siteName);

    if (!summary || !summary.success || summary.pendingCount === 0) {
      return {
        success: true,
        messageTamil: `🎉 *${siteName === 'all' ? 'அனைத்து சைட்களிலும்' : siteName + ' சைட்டில்'}* நிலுவையில் உள்ள பில்கள் (Pending Bills) எதுவும் இல்லை! அனைத்து தொகைகளும் வசூலிக்கப்பட்டுவிட்டன.`
      };
    }

    const itemsText = summary.pendingList.map((p, idx) =>
      `*${idx + 1}. ₹${p.amount}* - ${p.details}\n   📍 சைட்: ${p.site} | 📅 ${p.date} | 👤 கணக்கு: *${p.owedBy}* (போட்டவர்: ${p.paidOutBy})`
    ).join('\n\n');

    return {
      success: true,
      summary,
      messageTamil: `📊 *${siteName === 'all' ? 'அனைத்து சைட்கள்' : siteName} - நிலுவை பில்கள் & வசூல் அறிக்கை:*\n━━━━━━━━━━━━━━━━━━━━━━\n👷 *கான்ட்ராக்டரிடம் வசூலிக்க வேண்டியது:* *₹${summary.totalPendingContractor}*\n🏠 *ஹவுஸ் ஓனரிடம் வசூலிக்க வேண்டியது:* *₹${summary.totalPendingHouseOwner}*\n💰 *மொத்த நிலுவைத் தொகை (Grand Total):* *₹${summary.grandTotalPending}* (${summary.pendingCount} பில்கள்)\n━━━━━━━━━━━━━━━━━━━━━━\n\n📌 *நிலுவை பில்களின் பட்டியல்:*\n${itemsText}\n\n━━━━━━━━━━━━━━━━━━━━━━\n_💡 குறிப்பு: பணம் வசூலானதும் 'கான்ட்ராக்டர்ட்ட காசு வாங்கியாச்சு' என்று சொன்னால் Status உடனடியாக 'Received' என அப்டேட் செய்யப்படும்._`
    };
  }

  // 13. Fetch Site Bills
  if (fnName === 'fetchSiteBills') {
    const siteName = args.siteName || 'General Site';
    const date = args.date || null;

    console.log(`🧾 [Fetch Bills Tool] Fetching bills for ${siteName}`);
    const bills = await googleDriveService.getSiteBills(siteName, date);

    if (!bills || bills.length === 0) {
      return {
        success: true,
        bills: [],
        messageTamil: `ℹ️ *${siteName}* சைட்டிற்கு பில்கள் எதுவும் Google Sheet-ல் பதிவாகவில்லை.`
      };
    }

    const latestWithImage = bills.find(b => b.fileId);
    if (latestWithImage && latestWithImage.fileId) {
      try {
        console.log(`📥 [Fetch Bills Tool] Downloading bill image for ${siteName} (File ID: ${latestWithImage.fileId})...`);
        const imageBytes = await googleDriveService.downloadFileBinary(latestWithImage.fileId);
        if (imageBytes && imageBytes.length > 0) {
          queueImage(chatId, {
            buffer: imageBytes,
            caption: `🧾 *${siteName} - சைட் பில் (₹${latestWithImage.amount})*\n📅 தேதி: ${latestWithImage.date} | வாங்கியவர்: ${latestWithImage.worker}\n💳 Paid by: ${latestWithImage.paidBy}`
          });
          console.log(`📸 [Fetch Bills Tool] Queued bill photo for direct WhatsApp delivery! (${imageBytes.length} bytes)`);
        }
      } catch (imgErr) {
        console.warn('[Fetch Bills Tool] Bill photo download warning:', imgErr.message);
      }
    }

    const totalAmount = bills.reduce((sum, b) => sum + (b.amount || 0), 0);
    const billList = bills.map((b, idx) => `*${idx + 1}. ₹${b.amount}* - ${b.details}\n   📅 ${b.date} | 👷 ${b.worker} | 💳 Paid by: ${b.paidBy}`).join('\n\n');

    return {
      success: true,
      totalAmount,
      count: bills.length,
      messageTamil: `🧾 *${siteName} - சைட் பில்கள் அறிக்கை (${bills.length} பில்கள்):*\n━━━━━━━━━━━━━━━━━━━━━━\n${billList}\n\n━━━━━━━━━━━━━━━━━━━━━━\n💵 *மொத்த செலவு (Total):* *₹${totalAmount}*\n\n_குறிப்பு: பில் போட்டோ நேரடியாக வாட்ஸ்அப்பில் அனுப்பப்படுகிறது._`
    };
  }

  // 14. Delete Attendance Record
  if (fnName === 'deleteAttendanceRecord') {
    const workerName = args.workerName;
    const date = args.date || getISTDateString();
    console.log(`🗑️ [Delete Attendance Tool] Deleting attendance for ${workerName} on ${date}`);

    const res = await googleDriveService.deleteDailyAttendanceRecord(date, workerName);
    if (res && res.success) {
      return {
        success: true,
        messageTamil: `🗑️ *வருகைப் பதிவு வெற்றிகரமாக நீக்கப்பட்டது (Deleted)!*\n\n📅 *தேதி:* ${date}\n👷 *தொழிலாளி:* ${res.matchedRow?.name || workerName}\n📍 *சைட்:* ${res.matchedRow?.site || 'Site'}\n\n📊 Google Sheet \`Daily_Attendance_Site_Log\`-ல் இருந்து இந்த வரி முழுமையாக நீக்கப்பட்டுவிட்டது.`
      };
    } else {
      return {
        success: false,
        messageTamil: `⚠️ வருகைப் பதிவை நீக்குவதில் தடங்கல்: ${res?.error || 'பதிவு கிடைக்கவில்லை'}`
      };
    }
  }

  // 15. Delete Site Bill
  if (fnName === 'deleteSiteBill') {
    const siteName = args.siteName || 'all';
    const amount = args.amount ? Number(args.amount) : null;
    const date = args.date || null;
    console.log(`🗑️ [Delete Site Bill Tool] Deleting bill for ${siteName} (Amount: ${amount})`);

    const res = await googleDriveService.deleteSiteBill(siteName, amount, date);
    if (res && res.success) {
      return {
        success: true,
        messageTamil: `🗑️ *சைட் பில் வெற்றிகரமாக நீக்கப்பட்டது (Deleted)!*\n\n📍 *சைட்:* ${res.matchedBill.site}\n💰 *தொகை:* *₹${res.matchedBill.amount}*\n📅 *தேதி:* ${res.matchedBill.date}\n📝 *விவரம்:* ${res.matchedBill.details}\n\n📊 Google Sheet \`Site_Bills_Log\`-ல் இருந்த வரியும், Google Drive-ல் இருந்த பில் போட்டோவும் நீக்கப்பட்டுவிட்டது.`
      };
    } else {
      return {
        success: false,
        messageTamil: `⚠️ பில்லை நீக்குவதில் குறிப்பு: ${res?.error || 'பொருத்தமான பில் கிடைக்கவில்லை'}`
      };
    }
  }

  // 16. Manage Live Behavior Rules
  if (fnName === 'manageLiveBehaviorRule') {
    const adminRules = require('./adminRulesManager');
    const action = args.action || 'list';

    if (action === 'add' && args.ruleText) {
      adminRules.addDirective(args.ruleText);
      return {
        success: true,
        messageTamil: `✅ *அண்ணே, புதிய நடத்தை விதி (Live Rule) வெற்றிகரமாக சேர்க்கப்பட்டது!*\n\n📌 *விதி:* "${args.ruleText}"\n\n_இனிமேல் வாட்ஸ்அப் மற்றும் இன்ஸ்டாகிராமில் வரும் அனைத்து வாடிக்கையாளர் மெசேஜ்களுக்கும் இந்த விதி உடனடியாகப் பின்பற்றப்படும்._`
      };
    }

    if (action === 'list') {
      const text = adminRules.getDirectivesText();
      return {
        success: true,
        messageTamil: `📋 *தற்போது அமலில் உள்ள நேரலை விதிகள் (Active Live Rules):*\n\n${text}\n\n_💡 குறிப்பு: புதிய விதி சேர்க்க: '!rule <விதி>' அல்லது நீக்க: '!delrule <எண்>' என அனுப்பலாம்._`
      };
    }

    if (action === 'delete' && args.ruleIndex) {
      const ok = adminRules.removeDirective(Number(args.ruleIndex));
      if (ok) {
        return {
          success: true,
          messageTamil: `✅ *விதி #${args.ruleIndex} வெற்றிகரமாக நீக்கப்பட்டது!*`
        };
      } else {
        return {
          success: false,
          messageTamil: `⚠️ விதி #${args.ruleIndex} கிடைக்கவில்லை.`
        };
      }
    }

    if (action === 'clear') {
      adminRules.clearDirectives();
      return {
        success: true,
        messageTamil: `✅ *அனைத்து தனிப்பயன் விதிகளும் நீக்கப்பட்டுவிட்டன. பாட் வழக்கமான நிலைக்குத் திரும்பியது.*`
      };
    }
  }

  // 18. Log Tools Checkout (Tools_Tracking_Log)
  if (fnName === 'logToolsCheckout') {
    const siteName = args.siteName || lastActiveSiteName || 'General Site';
    lastActiveSiteName = siteName;
    const responsiblePerson = args.responsiblePerson || 'Site Lead';
    const tools = Array.isArray(args.tools) && args.tools.length > 0 ? args.tools : [];
    const dateStr = args.date || getISTDateString();

    const exifParts = [];
    if (media && media.exif && media.exif.dateTimeOriginal) exifParts.push(`Camera: ${media.exif.dateTimeOriginal}`);
    if (media && media.exif && media.exif.mapsUrl) exifParts.push(`GPS: ${media.exif.mapsUrl}`);
    const exifSuffix = exifParts.length > 0 ? ` | ${exifParts.join(' | ')}` : '';

    const res = await googleDriveService.recordToolsCheckout({
      siteName,
      responsiblePerson,
      tools,
      date: dateStr,
      notes: `${args.notes || 'Site dispatch'}${exifSuffix}`
    });

    const toolsBullet = tools.map(t => `• ${t.toolName} (${t.quantity || 1} Nos)`).join('\n');
    const gpsLine = (media && media.exif && media.exif.mapsUrl) ? `\n📌 *GPS Location:* ${media.exif.mapsUrl}` : '';
    const camLine = (media && media.exif && media.exif.dateTimeOriginal) ? `\n🕒 *Camera Time:* ${media.exif.dateTimeOriginal}` : '';
    return {
      success: Boolean(res && res.success),
      messageTamil: (res && res.success)
        ? `🧰 *டூல்ஸ் சைட் டிராக்கிங் பதிவு செய்யப்பட்டது!*\n━━━━━━━━━━━━━━━━━━━━━━\n📍 *சைட்:* ${siteName}\n👷 *பொறுப்பாளர்:* ${responsiblePerson}\n📅 *தேதி:* ${dateStr}${camLine}${gpsLine}\n🛠️ *எடுத்துச் சென்ற டூல்ஸ்:*\n${toolsBullet}\n━━━━━━━━━━━━━━━━━━━━━━\n_Google Sheet \`Tools_Tracking_Log\`-ல் "Out at Site" எனப் பதிவாகியுள்ளது. மாலை திரும்பியதும் அப்டேட் செய்யவும்._`
        : `⚠️ டூல்ஸ் பதிவு செய்வதில் சிக்கல்: ${res && res.error ? res.error : 'Unknown error'}`
    };
  }

  // 19. Update Tools Return Status (Returned / Left at Site)
  if (fnName === 'updateToolsReturn') {
    const siteName = args.siteName || lastActiveSiteName || 'General Site';
    const status = args.status || 'Returned';
    const toolNames = Array.isArray(args.toolNames) ? args.toolNames : [];

    const exifParts = [];
    if (media && media.exif && media.exif.dateTimeOriginal) exifParts.push(`Camera: ${media.exif.dateTimeOriginal}`);
    if (media && media.exif && media.exif.mapsUrl) exifParts.push(`GPS: ${media.exif.mapsUrl}`);
    const exifSuffix = exifParts.length > 0 ? ` | ${exifParts.join(' | ')}` : '';

    const res = await googleDriveService.updateToolsReturnStatus({
      siteName,
      toolNames,
      status,
      notes: `${args.notes || ''}${exifSuffix}`.trim()
    });

    if (!res || !res.success || !res.matchedItems || res.matchedItems.length === 0) {
      return {
        success: false,
        messageTamil: `ℹ️ *${siteName}* சைட்டில் நிலுவையில் உள்ள (Out at Site) டூல்ஸ் பதிவுகள் எதுவும் காணப்படவில்லை.`
      };
    }

    const listText = res.matchedItems.map(m => `• ${m.tool} (${m.qty}) — ${m.person}`).join('\n');
    const isReturned = status === 'Returned';
    const gpsLine = (media && media.exif && media.exif.mapsUrl) ? `\n📌 *GPS Location:* ${media.exif.mapsUrl}` : '';
    const camLine = (media && media.exif && media.exif.dateTimeOriginal) ? `\n🕒 *Camera Time:* ${media.exif.dateTimeOriginal}` : '';
    return {
      success: true,
      messageTamil: isReturned
        ? `✅ *டூல்ஸ் திரும்பப் பெறப்பட்டதாகப் பதிவு செய்யப்பட்டது!*\n━━━━━━━━━━━━━━━━━━━━━━\n📍 *சைட்:* ${siteName}${camLine}${gpsLine}\n🛠️ *திரும்பிய டூல்ஸ் (${res.matchedItems.length}):*\n${listText}\n━━━━━━━━━━━━━━━━━━━━━━\n_\`Tools_Tracking_Log\`-ல் "Returned" என அப்டேட் செய்யப்பட்டது._`
        : `⚠️ *சைட்டில் டூல்ஸ் விட்டு வரப்பட்டதாகக் குறிக்கப்பட்டது!*\n━━━━━━━━━━━━━━━━━━━━━━\n📍 *சைட்:* ${siteName}${camLine}${gpsLine}\n🛠️ *சைட்டில் உள்ள டூல்ஸ்:*\n${listText}\n━━━━━━━━━━━━━━━━━━━━━━\n_\`Tools_Tracking_Log\`-ல் "Left at Site" எனப் பதிவாகியுள்ளது._`
    };
  }

  // 20. Query Tools Status
  if (fnName === 'queryToolsStatus') {
    const res = await googleDriveService.queryToolsStatus({
      siteName: args.siteName || null,
      toolName: args.toolName || null,
      responsiblePerson: args.responsiblePerson || null,
      statusFilter: args.statusFilter || 'pending'
    });

    if (!res || !res.success || res.records.length === 0) {
      return {
        success: true,
        messageTamil: `✅ *எந்த டூல்ஸும் சைட்டில் நிலுவையில் இல்லை!* (அனைத்து டூல்ஸும் திரும்ப வந்துவிட்டன.)`
      };
    }

    const lines = res.records.map((r, idx) =>
      `${idx + 1}. 🛠️ *${r.toolName}* (${r.quantity}) — 📍 *${r.siteName}*\n   👷 பொறுப்பு: ${r.responsiblePerson} | 📅 ${r.date} | நிலை: *${r.status}*`
    ).join('\n');

    return {
      success: true,
      count: res.records.length,
      messageTamil: `🧰 *டூல்ஸ் டிராக்கிங் நிலவரம் (${res.records.length} பதிவுகள்):*\n━━━━━━━━━━━━━━━━━━━━━━\n${lines}\n━━━━━━━━━━━━━━━━━━━━━━\n📊 *Google Sheet:* \`Tools_Tracking_Log\``
    };
  }

  // 21. Log Site Tea Expense (Site_Tea_Expense_Log)
  if (fnName === 'logSiteTeaExpense') {
    const siteName = args.siteName || lastActiveSiteName || 'General Site';
    lastActiveSiteName = siteName;
    const dateStr = args.date || getISTDateString();
    const teaCashHolder = args.teaCashHolder || 'Site Lead';
    const amount = Number(args.amount) || 0;
    const laborCount = Number(args.laborCount) || 1;
    const workersList = args.workersList || teaCashHolder;

    if (!args.allowExtra) {
      const authCheck = checkTeaHolderAllowed(siteName, teaCashHolder);
      if (!authCheck.allowed) {
        if (authCheck.reason === 'site_designated') {
          return {
            success: false,
            unauthorizedBlocked: true,
            messageTamil: `🚫 *டீ காசு அனுமதி மறுக்கப்பட்டது!*\n\n📍 *${siteName}* சைட்டுக்கு டீ காசு பொறுப்பாளர் *${authCheck.designated}* மட்டும்தான்.\n❌ *${teaCashHolder}* கிட்ட டீ காசு கொடுக்க அனுமதி இல்லை.\n\n_எல்லார்கிட்டயும் டீ காசு கொடுக்கப்படாது. மாற்ற வேண்டும் என்றால் "பொன்மேனி டீ காசு பொறுப்பாளர் [பெயர்] என மாற்று" என்று சொல்லுங்கள்._`
          };
        }
        if (authCheck.reason === 'global_list') {
          return {
            success: false,
            unauthorizedBlocked: true,
            messageTamil: `🚫 *டீ காசு அனுமதி மறுக்கப்பட்டது!*\n\n*${teaCashHolder}* அங்கீகரிக்கப்பட்ட டீ காசு பொறுப்பாளர் பட்டியலில் இல்லை.\n✅ *அனுமதிக்கப்பட்ட நபர்கள்:* ${authCheck.allowedList.join(', ')}\n\n_குறிப்பிட்ட நபர்களிடம் மட்டுமே டீ காசு கொடுக்கப்படும்._`
          };
        }
      }
    }

    const entryType = args.entryType === 'Cash_Given' ? 'Cash_Given' : 'Expense_Spent';
    const category = args.category || (entryType === 'Cash_Given' ? 'Top_Up' : 'Tea_Snacks');
    const timeSlot = args.timeSlot || (entryType === 'Cash_Given' ? 'Lump-Sum' : 'Morning');

    const res = await googleDriveService.recordSiteTeaExpense({
      date: dateStr,
      siteName,
      laborCount,
      workersList,
      teaCashHolder,
      entryType,
      category,
      timeSlot,
      billOwedBy: args.billOwedBy || 'Contractor',
      amount,
      notes: args.notes || (entryType === 'Cash_Given' ? 'Petty Cash Top-Up' : 'Tea & Snacks'),
      allowExtra: Boolean(args.allowExtra),
      trade: args.trade || 'Common'
    });

    if (res && res.unaccountedBalanceBlocked && res.wallet) {
      const w = res.wallet;
      return {
        success: false,
        unaccountedBalanceBlocked: true,
        messageTamil: `⚠️ *புதிய டீ காசு நிறுத்தப்பட்டது (பழைய கணக்கு பாக்கி உள்ளது)!*\n\n👤 *பொறுப்பாளர்:* ${w.holder}\n💵 *ஏற்கனவே கொடுத்தது:* ₹${w.totalGiven}\n🧾 *செலவு கணக்கு வந்தது:* ₹${w.totalSpent} (டீ: ₹${w.teaSpent || 0}, பொருள்: ₹${w.materialSpent || 0})\n💰 *கையில் உள்ள பாக்கி (Balance):* *₹${w.balance}*\n\n_முதலில் கையில் உள்ள ₹${w.balance}-க்கு கணக்கு கொடுத்தால் தான் அடுத்த அமௌன்ட் போட முடியும்! (கட்டாயம் சேர்க்க வேண்டுமென்றால் "கூடுதல் டீ காசு சேர்" எனக் குறிப்பிடவும்)._`
      };
    }

    const w = res && res.wallet ? res.wallet : { totalGiven: amount, totalSpent: 0, balance: 0 };
    let msg = '';
    if (res && res.success) {
      if (entryType === 'Cash_Given') {
        msg = `💰 *டீ காசு Wallet Top-Up பதிவு செய்யப்பட்டது!*\n━━━━━━━━━━━━━━━━━━━━━━\n👤 *பொறுப்பாளர்:* ${teaCashHolder}\n📍 *சைட்:* ${siteName}\n💵 *புதிதாகக் கொடுத்தது:* ₹${amount}\n💳 *மொத்த கையிருப்பு (Balance):* *₹${w.balance}*\n📅 *தேதி:* ${dateStr}\n━━━━━━━━━━━━━━━━━━━━━━\n_\`Site_Tea_Expense_Log\`-ல் பதிவானது._`;
      } else if (category === 'Site_Material_Bill') {
        msg = `🛠️☕ *டீ காசுல இருந்து அவசர சைட் பொருள் பில் கழிக்கப்பட்டது!*\n━━━━━━━━━━━━━━━━━━━━━━\n📍 *சைட்:* ${siteName} (${timeSlot})\n👤 *செலவு செய்தவர்:* ${teaCashHolder}\n💵 *பொருள் செலவு:* ₹${amount}\n🧾 *யாருடைய கணக்கு:* ${args.billOwedBy || 'Contractor'} (${res.billSynced ? 'Site_Bills_Log-ல் Pending-ஆகப் பதிவானது ✅' : 'பதிவானது'})\n💳 *${teaCashHolder} கையில் மீதி Balance:* *₹${w.balance}*\n━━━━━━━━━━━━━━━━━━━━━━`;
      } else {
        msg = `☕ *சைட் டீ காசு செலவு பதிவு செய்யப்பட்டது!*\n━━━━━━━━━━━━━━━━━━━━━━\n📍 *சைட்:* ${siteName} (*${timeSlot}*)\n👷 *ஆட்கள் (${laborCount} பேர்):* ${workersList}\n👤 *பொறுப்பாளர்:* ${teaCashHolder}\n💵 *டீ செலவு:* ₹${amount}\n💳 *${teaCashHolder} கையில் மீதி Balance:* *₹${w.balance}*\n📅 *தேதி:* ${dateStr}\n━━━━━━━━━━━━━━━━━━━━━━\n_\`Site_Tea_Expense_Log\`-ல் சேமிக்கப்பட்டது._`;
      }
    }

    return {
      success: Boolean(res && res.success),
      messageTamil: (res && res.success)
        ? msg
        : `⚠️ டீ காசு பதிவு செய்வதில் சிக்கல்: ${res && res.error ? res.error : 'Unknown error'}`
    };
  }

  // 22. Query Site Tea Expenses
  if (fnName === 'querySiteTeaExpenses') {
    const targetDate = args.date || getISTDateString();
    const res = await googleDriveService.querySiteTeaExpenses({
      date: args.date === 'all' ? null : targetDate,
      siteName: args.siteName || null,
      holderName: args.holderName || null
    });

    if (!res || !res.success || (res.records.length === 0 && (!res.walletList || res.walletList.length === 0))) {
      return {
        success: true,
        messageTamil: `ℹ️ *${args.date === 'all' ? 'இதுவரை' : targetDate}* சைட் டீ காசு பதிவுகள் எதுவும் \`Site_Tea_Expense_Log\`-ல் இல்லை.`
      };
    }

    const lines = res.records.map((r, idx) => {
      const amtText = r.entryType === 'Cash_Given' ? `+₹${r.cashGiven} (கொடுத்தது)` : `-₹${r.expenseSpent} (${r.category === 'Site_Material_Bill' ? 'பொருள் பில்' : 'டீ'})`;
      return `${idx + 1}. 📍 *${r.siteName}* [${r.timeSlot}] — *${amtText}*\n   👤 *${r.teaCashHolder}* | 📅 ${r.date}`;
    }).join('\n');

    const walletLines = (res.walletList || []).map(w =>
      `• 👤 *${w.holder}:* கொடுத்தது ₹${w.totalGiven} | செலவு ₹${w.totalSpent} | *பாக்கி: ₹${w.balance}*`
    ).join('\n');

    return {
      success: true,
      totalGiven: res.totalGiven,
      totalSpent: res.totalSpent,
      messageTamil: `☕ *சைட் டீ காசு & கையிருப்பு விபரம்:*\n━━━━━━━━━━━━━━━━━━━━━━\n${lines || '_(இன்றைய பதிவுகள் இல்லை)_'}\n\n💳 *நபர் வாரியாக கையிருப்பு (Running Balance):*\n${walletLines || 'இல்லை'}\n━━━━━━━━━━━━━━━━━━━━━━\n📊 *Google Sheet:* \`Site_Tea_Expense_Log\``
    };
  }

  // 22b. Manage Designated Tea Cash Holders (Particular Person Only Rule)
  if (fnName === 'manageTeaCashHolder') {
    const action = args.action || 'list';
    const cfg = loadTeaHolders();

    if (action === 'set_site' && args.siteName && args.holderName) {
      cfg.bySite[args.siteName.trim()] = args.holderName.trim();
      saveTeaHolders(cfg);
      return {
        success: true,
        messageTamil: `✅ *டீ காசு பொறுப்பாளர் நிர்ணயிக்கப்பட்டார்!*\n\n📍 *சைட்:* ${args.siteName.trim()}\n👤 *அங்கீகரிக்கப்பட்ட நபர்:* *${args.holderName.trim()}* மட்டுமே\n\n_இனி இந்த சைட்டுக்கு வேறு யார் பெயரிலும் டீ காசு பதிவு செய்யப்படாது._`
      };
    }

    if (action === 'set_global' && Array.isArray(args.allowedHolders) && args.allowedHolders.length > 0) {
      cfg.globalAllowed = args.allowedHolders.map(h => h.trim()).filter(Boolean);
      saveTeaHolders(cfg);
      return {
        success: true,
        messageTamil: `✅ *டீ காசு அங்கீகரிக்கப்பட்ட நபர்கள் பட்டியல் சேமிக்கப்பட்டது!*\n\n👥 *அனுமதிக்கப்பட்டவர்கள்:* ${cfg.globalAllowed.join(', ')}\n\n_இவர்கள் தவிர வேறு யாருக்கும் டீ காசு பதிவு செய்யப்படாது._`
      };
    }

    if (action === 'remove_site' && args.siteName) {
      const k = Object.keys(cfg.bySite).find(x => namesMatch(x, args.siteName));
      if (k) delete cfg.bySite[k];
      saveTeaHolders(cfg);
      return {
        success: true,
        messageTamil: `✅ *${args.siteName}* சைட் டீ காசு பொறுப்பாளர் கட்டுப்பாடு நீக்கப்பட்டது.`
      };
    }

    const siteEntries = Object.entries(cfg.bySite).map(([s, h]) => `• 📍 *${s}:* ${h}`).join('\n');
    const globalText = cfg.globalAllowed.length > 0 ? cfg.globalAllowed.join(', ') : 'இன்னும் அமைக்கப்படவில்லை';
    return {
      success: true,
      messageTamil: `☕ *தற்போதைய டீ காசு பொறுப்பாளர்கள்:*\n\n*சைட் வாரியாக:*\n${siteEntries || '• தனிப்பட்ட சைட் விதி இல்லை'}\n\n*பொதுவான அனுமதி பட்டியல்:*\n• ${globalText}`
    };
  }

  // 23. Manage Site Master (Sites_Master_Profit)
  if (fnName === 'manageSiteMaster') {
    const siteName = args.siteName || lastActiveSiteName || 'General Site';
    lastActiveSiteName = siteName;
    const workType = args.workType || (Number(args.sqftArea) > 0 ? 'Sqft_Contract' : (Number(args.fixedBudgetAmount) > 0 ? 'Fixed_LumpSum' : 'Daily_Salary'));
    const engineerName = args.engineerName || 'Arasan Team';
    const sqftArea = Number(args.sqftArea) || 0;
    const sqftRate = Number(args.sqftRate) || 0;
    const fixedBudgetAmount = Number(args.fixedBudgetAmount) || 0;
    const materialPaidBy = args.materialPaidBy || 'Buyer';
    const status = args.status || 'Active';
    const electricalContract = Number(args.electricalBudget) > 0
      ? Number(args.electricalBudget)
      : (sqftArea > 0 && Number(args.electricalRate) > 0 ? sqftArea * Number(args.electricalRate) : 0);
    const plumbingContract = Number(args.plumbingBudget) > 0
      ? Number(args.plumbingBudget)
      : (sqftArea > 0 && Number(args.plumbingRate) > 0 ? sqftArea * Number(args.plumbingRate) : 0);

    const res = await googleDriveService.upsertSiteMaster({
      siteName,
      workType,
      engineerName,
      sqftArea,
      sqftRate,
      fixedBudgetAmount,
      materialPaidBy,
      status,
      electricalContract,
      plumbingContract
    });

    if (!res || !res.success) {
      return {
        success: false,
        messageTamil: `⚠️ சைட் விபரம் சேமிப்பதில் சிக்கல்: ${res && res.error ? res.error : 'Unknown error'}`
      };
    }

    const typeLabel = workType === 'Sqft_Contract'
      ? `Sq.ft காண்ட்ராக்ட் (${res.sqftArea.toLocaleString('en-IN')} sq.ft × ₹${res.sqftRate})`
      : (workType === 'Fixed_LumpSum'
        ? `பிக்ஸ்டு பட்ஜெட் (Fixed ₹${res.fixedBudgetAmount.toLocaleString('en-IN')})`
        : `சில்லறை / தினசரி சம்பள வேலை (Daily Salary)`);
    const matLabel = materialPaidBy === 'Self' ? 'நாம் வாங்குகிறோம் (Self — பட்ஜெட்டில் கழியும்)' : 'பார்ட்டி / பில்டர் (Buyer)';

    return {
      success: true,
      ...res,
      messageTamil: `🏗️ *சைட் மாஸ்டர் & ப்ராஃபிட் டிராக்கர் ${res.action === 'updated' ? 'அப்டேட் செய்யப்பட்டது' : 'சேர்க்கப்பட்டது'}!*\n━━━━━━━━━━━━━━━━━━━━━━\n📍 *சைட் / வேலை:* ${res.siteName}\n🏷️ *வேலை வகை:* ${typeLabel}\n👷‍♂️ *பார்ட்டி / கான்ட்ராக்டர்:* ${res.engineerName}\n🧱 *மெட்டீரியல்:* ${matLabel}\n${res.totalContract > 0 ? `💰 *மொத்த மதிப்பு:* ₹${res.totalContract.toLocaleString('en-IN')}\n` : ''}━━━━━━━━━━━━━━━━━━━━━━\n_இனி இந்த வேலைக்குப் போகும் Electrical, Plumbing லேபர், டீ & மெட்டீரியல் செலவு அனைத்தும் \`Sites_Master_Profit\` ஷீட்டில் தானாகக் கழிந்து நிகர ப்ராஃபிட் (Net Profit) காட்டும்._`
    };
  }

  // 24. Get Site Profit Report
  if (fnName === 'getSiteProfitReport') {
    const siteName = args.siteName || null;
    const engineerName = args.engineerName || null;
    const res = await googleDriveService.getSiteProfitReport(siteName, engineerName);

    if (!res || !res.success || res.sites.length === 0) {
      return {
        success: true,
        messageTamil: `ℹ️ *\`Sites_Master_Profit\` ஷீட்டில் இன்னும் சைட் விபரங்கள் சேர்க்கப்படவில்லை.*\n\n_"புது சைட் ஆட் பண்ணு: பொன்மேனி, இன்ஜினியர் ராமச்சந்திரன், 1500 sq.ft, ரேட் ₹120"_ என்று அனுப்பினால் உடனே தொடங்கிவிடலாம்!`
      };
    }

    const lines = res.sites.map((s, idx) => {
      const rateInfo = s.workType === 'Sqft_Contract'
        ? `📐 ${s.sqftArea.toLocaleString('en-IN')} sq.ft × ₹${s.sqftRate} = *₹${s.totalContractAmount.toLocaleString('en-IN')}*`
        : (s.workType === 'Fixed_LumpSum'
          ? `💼 Fixed Budget: *₹${s.totalContractAmount.toLocaleString('en-IN')}* (மெட்டீரியல்: ${s.materialPaidBy})`
          : `🛠️ சில்லறை / Daily Salary வேலை (பில்: *₹${s.totalContractAmount.toLocaleString('en-IN')}*)`);
      const elecPct = s.electricalContract > 0 ? ((s.electricalProfit / s.electricalContract) * 100).toFixed(1) : null;
      const plumbPct = s.plumbingContract > 0 ? ((s.plumbingProfit / s.plumbingContract) * 100).toFixed(1) : null;
      const totalTaggedExp = (s.electricalExpense || 0) + (s.plumbingExpense || 0);
      const totalAllExp = (s.teaExpense || 0) + (s.petrolExpense || 0) + (s.materialCostByUs || 0);
      const commonExp = Math.max(0, totalAllExp - totalTaggedExp);

      const tradeBlock = (s.electricalContract > 0 || s.plumbingContract > 0 || totalTaggedExp > 0)
        ? `\n   ━━━━━━━━━━━━━━━━━━━━\n` +
          `   ⚡ *Electrical:* ` +
          (s.electricalContract > 0 ? `ஒப்பந்தம் ₹${s.electricalContract.toLocaleString('en-IN')} | ` : '') +
          `லேபர் ₹${s.electricalLaborCost.toLocaleString('en-IN')} | செலவு ₹${(s.electricalExpense || 0).toLocaleString('en-IN')}` +
          (s.electricalContract > 0 ? ` | *Profit: ₹${(s.electricalProfit || 0).toLocaleString('en-IN')} (${elecPct}%)*` : '') + `\n` +
          `   🔧 *Plumbing:* ` +
          (s.plumbingContract > 0 ? `ஒப்பந்தம் ₹${s.plumbingContract.toLocaleString('en-IN')} | ` : '') +
          `லேபர் ₹${s.plumbingLaborCost.toLocaleString('en-IN')} | செலவு ₹${(s.plumbingExpense || 0).toLocaleString('en-IN')}` +
          (s.plumbingContract > 0 ? ` | *Profit: ₹${(s.plumbingProfit || 0).toLocaleString('en-IN')} (${plumbPct}%)*` : '') + `\n` +
          (commonExp > 0 ? `   🤝 *Common (பொது செலவு):* ₹${commonExp.toLocaleString('en-IN')}\n` : '')
        : '';

      return `${idx + 1}. 📍 *${s.siteName}* (${s.engineerName}) [${s.status}]\n` +
        `   ${rateInfo}\n` +
        `   💵 இதுவரை வாங்கியது: ₹${s.amountReceived.toLocaleString('en-IN')} | பாக்கி: ₹${s.balanceReceivable.toLocaleString('en-IN')}\n` +
        `   ⚡ Electrical லேபர்: ₹${s.electricalLaborCost.toLocaleString('en-IN')}\n` +
        `   🔧 Plumbing லேபர்: ₹${s.plumbingLaborCost.toLocaleString('en-IN')}\n` +
        (s.otherLaborCost > 0 ? `   👷 General லேபர்: ₹${s.otherLaborCost.toLocaleString('en-IN')}\n` : '') +
        `   ☕ டீ செலவு: ₹${s.teaExpense.toLocaleString('en-IN')}\n` +
        (s.petrolExpense > 0 ? `   ⛽ பெட்ரோல் / இதர செலவு: ₹${s.petrolExpense.toLocaleString('en-IN')}\n` : '') +
        (s.materialCostByUs > 0 ? `   🧱 நமது மெட்டீரியல் செலவு: ₹${s.materialCostByUs.toLocaleString('en-IN')}\n` : '') +
        tradeBlock +
        `   ✨ *மொத்த நிகர ப்ராஃபிட் (Whole Site Net Profit): ₹${s.netProfit.toLocaleString('en-IN')} (${s.profitPercent}%)*`;
    }).join('\n\n');

    return {
      success: true,
      sites: res.sites,
      messageTamil: `📊 *சைட் வாரியான லேபர் செலவு, வசூல் & ப்ராஃபிட் ரிப்போர்ட்:*\n━━━━━━━━━━━━━━━━━━━━━━\n${lines}\n━━━━━━━━━━━━━━━━━━━━━━\n📊 *Google Sheet:* \`Sites_Master_Profit\``
    };
  }

  // 25. Record Staged Site Payment (with Multi-Site Split Confirmation)
  if (fnName === 'recordSitePayment') {
    const engineerName = args.engineerName || 'Contractor';
    const totalAmount = Number(args.totalAmount) || 0;
    const splits = Array.isArray(args.splits) ? args.splits : [];
    const paymentMode = args.paymentMode || 'Cash/UPI';
    const stageNotes = args.stageNotes || 'Stage payment';
    const dateStr = args.date || getISTDateString();

    if (splits.length === 0) {
      const siteLookup = await googleDriveService.getSiteProfitReport(null, engineerName);
      const matchingSites = (siteLookup && siteLookup.sites) ? siteLookup.sites : [];

      if (matchingSites.length === 1) {
        // Only 1 site under this contractor — log directly to that site
        const singleSite = matchingSites[0].siteName;
        const saveRes = await googleDriveService.recordSitePaymentSplits({
          engineerName,
          splits: [{ siteName: singleSite, amount: totalAmount }],
          paymentMode,
          stageNotes,
          date: dateStr,
          trade: args.trade || 'Common'
        });
        return {
          success: Boolean(saveRes && saveRes.success),
          messageTamil: (saveRes && saveRes.success)
            ? `💰 *சைட் ஸ்டேஜ் பேமெண்ட் பதிவு செய்யப்பட்டது!*\n━━━━━━━━━━━━━━━━━━━━━━\n👷‍♂️ *கான்ட்ராக்டர்:* ${engineerName}\n📍 *சைட்:* ${singleSite}\n💵 *பெற்ற தொகை:* ₹${totalAmount.toLocaleString('en-IN')} (${paymentMode})\n📅 *தேதி:* ${dateStr}\n━━━━━━━━━━━━━━━━━━━━━━\n_\`Site_Payments_Received_Log\` & \`Sites_Master_Profit\`-ல் அப்டேட் செய்யப்பட்டது._`
            : `⚠️ பேமெண்ட் பதிவு செய்வதில் சிக்கல்.`
        };
      }

      if (matchingSites.length > 1) {
        // Multiple sites under this contractor — suggest a split & ASK the user before saving!
        const totalLabor = matchingSites.reduce((sum, s) => sum + (s.totalLaborCost || 0), 0);
        const siteLines = matchingSites.map((s, idx) => {
          const suggested = totalLabor > 0
            ? Math.round((s.totalLaborCost / totalLabor) * totalAmount)
            : Math.round(totalAmount / matchingSites.length);
          return `${idx + 1}. 📍 *${s.siteName}* — லேபர் செலவு: ₹${s.totalLaborCost.toLocaleString('en-IN')} | இதுவரை வாங்கியது: ₹${s.amountReceived.toLocaleString('en-IN')} | பாக்கி: ₹${s.balanceReceivable.toLocaleString('en-IN')}\n   💡 *பரிந்துரை:* ₹${suggested.toLocaleString('en-IN')}`;
        }).join('\n');

        return {
          success: true,
          awaitingSplitConfirmation: true,
          messageTamil: `🤔 *${engineerName}* கிட்ட இருந்து *₹${totalAmount.toLocaleString('en-IN')}* வந்துள்ளது. இவர் கீழ் *${matchingSites.length} சைட்டுகள்* உள்ளன:\n━━━━━━━━━━━━━━━━━━━━━━\n${siteLines}\n━━━━━━━━━━━━━━━━━━━━━━\n❓ *இந்த ₹${totalAmount.toLocaleString('en-IN')}-ஐ எந்தெந்த சைட்டுக்கு எவ்வளவு பிரித்துப் போடலாம்?* (உதாரணம்: *"50-50 போடு"* அல்லது *"பொன்மேனி 30,000, ஆனையூர் 20,000"* என்று சொல்லுங்கள் — உடனே அப்டேட் செய்துவிடுகிறேன்!)`
        };
      }

      return {
        success: false,
        awaitingSplitConfirmation: true,
        messageTamil: `ℹ️ *${engineerName}* பெயரில் \`Sites_Master_Profit\` ஷீட்டில் இன்னும் சைட்டுகள் சேர்க்கப்படவில்லை. எந்த சைட்டுக்கு இந்த *₹${totalAmount.toLocaleString('en-IN')}*-ஐப் பதிய வேண்டும் என்று சைட் பெயரைச் சொல்லுங்கள்!`
      };
    }

    const saveRes = await googleDriveService.recordSitePaymentSplits({
      engineerName,
      splits,
      paymentMode,
      stageNotes,
      date: dateStr,
      trade: args.trade || 'Common'
    });

    const splitLines = splits.map(s => `• 📍 *${s.siteName}:* ₹${Number(s.amount).toLocaleString('en-IN')}`).join('\n');
    return {
      success: Boolean(saveRes && saveRes.success),
      messageTamil: (saveRes && saveRes.success)
        ? `✅ *சைட் வாரியாக ஸ்டேஜ் பேமெண்ட் பிரித்துப் பதிவு செய்யப்பட்டது!*\n━━━━━━━━━━━━━━━━━━━━━━\n👷‍♂️ *கான்ட்ராக்டர்:* ${engineerName}\n💰 *மொத்த தொகை:* ₹${totalAmount.toLocaleString('en-IN')} (${paymentMode})\n${splitLines}\n📅 *தேதி:* ${dateStr}\n━━━━━━━━━━━━━━━━━━━━━━\n_\`Site_Payments_Received_Log\` & \`Sites_Master_Profit\` ஷீட்டில் அப்டேட் செய்யப்பட்டது._`
        : `⚠️ பேமெண்ட் பதிவு செய்வதில் சிக்கல்: ${saveRes && saveRes.error ? saveRes.error : 'Unknown error'}`
    };
  }

  // 26. Record General / Petrol Expense
  if (fnName === 'recordGeneralExpense') {
    const category = args.category || 'Petrol';
    const amount = Number(args.amount) || 0;
    const workerName = args.workerName || 'Team';
    const siteName = args.siteName || lastActiveSiteName || 'General';
    const paidBy = args.paidBy || 'Self';
    const notes = args.notes || '';
    const date = args.date || getISTDateString();

    const res = await googleDriveService.recordGeneralExpense({ date, category, workerName, siteName, amount, paidBy, notes, trade: args.trade || 'Common' });
    if (!res || !res.success) {
      return { success: false, messageTamil: `⚠️ செலவு பதிவு செய்வதில் சிக்கல்: ${res && res.error ? res.error : 'Unknown error'}` };
    }
    return {
      success: true,
      ...res,
      messageTamil: `⛽ *செலவு வெற்றிகரமாகப் பதிவு செய்யப்பட்டது!*\n━━━━━━━━━━━━━━━━━━━━━━\n🏷️ *வகை:* ${res.category}\n💰 *தொகை:* ₹${res.amount.toLocaleString('en-IN')}\n👷 *நபர்:* ${res.workerName}\n📍 *சைட்:* ${res.siteName}\n💳 *கொடுத்தது:* ${res.paidBy}\n📅 *தேதி:* ${res.date}${res.notes ? `\n📝 *குறிப்பு:* ${res.notes}` : ''}\n━━━━━━━━━━━━━━━━━━━━━━\n_\`General_Expenses_Log\` ஷீட்டில் பதிவு செய்யப்பட்டது — வார சம்பள செட்டில்மெண்டிலும் தானாகக் காட்டும்!_`
    };
  }

  // 27. Query General / Petrol Expenses
  if (fnName === 'queryGeneralExpenses') {
    const days = args.days !== undefined ? Number(args.days) : 7;
    const res = await googleDriveService.getGeneralExpenses({
      category: args.category || null,
      workerName: args.workerName || null,
      siteName: args.siteName || null,
      days
    });
    if (!res || !res.success) {
      return { success: false, messageTamil: `⚠️ செலவு விபரம் எடுப்பதில் சிக்கல்.` };
    }
    if (res.expenses.length === 0) {
      return { success: true, totalAmount: 0, messageTamil: `ℹ️ கடந்த ${days || 'அனைத்து'} நாட்களில் \`General_Expenses_Log\`-ல் பெட்ரோல்/இதர செலவுகள் எதுவும் இல்லை.` };
    }
    const lines = res.expenses.map((e, i) => `${i + 1}. ${e.date} | *${e.category}* (${e.workerName} - ${e.siteName}): *₹${e.amount.toLocaleString('en-IN')}* [${e.paidBy}]${e.notes ? ` — ${e.notes}` : ''}`).join('\n');
    return {
      success: true,
      totalAmount: res.totalAmount,
      expenses: res.expenses,
      messageTamil: `⛽ *பெட்ரோல் & இதர செலவுகள் (${days > 0 ? `கடந்த ${days} நாட்கள்` : 'முழு பட்டியல்'}):*\n━━━━━━━━━━━━━━━━━━━━━━\n${lines}\n━━━━━━━━━━━━━━━━━━━━━━\n💰 *மொத்த செலவு:* *₹${res.totalAmount.toLocaleString('en-IN')}*`
    };
  }

  return { error: `Unknown tool function: ${fnName}` };
}

module.exports = {
  CONTRACTOR_PROFILE,
  PLUMBING_ELECTRICAL_TOOLS,
  buildPlumbingElectricalSystemPrompt,
  executePlumbingElectricalToolCall,
  loadLaborers,
  loadPhotosArchive,
  getQueuedImage
};
