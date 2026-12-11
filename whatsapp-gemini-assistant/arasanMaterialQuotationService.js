const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const googleDriveService = require('./googleDriveService');

const TEMPLATES_PATH = path.resolve(__dirname, 'data', 'arasan_material_templates.json');
const SITE_CONTACTS_PATH = path.resolve(__dirname, 'data', 'arasan_site_contacts.json');
const HISTORY_PATH = path.resolve(__dirname, 'data', 'arasan_material_history.json');
const ARASAN_SHEET_ID = '1dH7K9IYVSSCAqznNxjz5j-Sv62i-vnw40I8t_3Ep5kc';

const DEFAULT_STAGES = [
  // ==================== ELECTRICAL SERVICES (TAMIL NADU) ====================
  {
    id: 'temporary_service',
    category: 'electrical',
    phase: 'Phase 1 • Site Start',
    nameEn: '1. Temporary EB Service & Initial Borewell Power',
    nameTa: 'தற்காலிக EB இணைப்பு & போர்வெல் மோட்டார் பவர்',
    icon: '⚡',
    items: [
      { id: 'ts_1', nameEn: 'Weatherproof Service Wire (1-Phase)', nameTa: 'சர்வீஸ் ஒயர் (1-பேஸ்)', spec: '10 sq.mm 2-Core', brand: 'Finolex / Orbit', unit: 'Meter', defaultQty: 0 },
      { id: 'ts_2', nameEn: 'Weatherproof Service Wire (3-Phase)', nameTa: 'சர்வீஸ் ஒயர் (3-பேஸ்)', spec: '16 sq.mm 4-Core', brand: 'Finolex / Orbit', unit: 'Meter', defaultQty: 0 },
      { id: 'ts_3', nameEn: 'Temporary Meter Board (WPVC / Wood)', nameTa: 'மீட்டர் போர்டு', spec: '18" x 14"', brand: 'Standard', unit: 'Nos', defaultQty: 1 },
      { id: 'ts_4', nameEn: '32A DP MCB / Metal Clad Box', nameTa: '32A மெயின் MCB பாக்ஸ்', spec: '32A 2-Pole', brand: 'Havells / Legrand', unit: 'Nos', defaultQty: 1 },
      { id: 'ts_5', nameEn: 'Kit-Kat Fuse Carrier', nameTa: 'கிட்கேட் பியூஸ்', spec: '32A / 63A', brand: 'Anchor / Standard', unit: 'Nos', defaultQty: 1 },
      { id: 'ts_6', nameEn: 'Submersible Borewell Starter Panel', nameTa: 'போர்வெல் ஸ்டார்ட்டர் பாக்ஸ்', spec: '1HP / 1.5HP / 2HP with Relay', brand: 'L&T / CRI / Texmo', unit: 'Nos', defaultQty: 1 },
      { id: 'ts_7', nameEn: '3-Core Submersible Flat Cable (Underground Bore)', nameTa: 'போர்வெல் சப்மெர்சிபிள் கேபிள்', spec: '2.5 / 4.0 sq.mm', brand: 'Finolex / Polycab', unit: 'Meter', defaultQty: 0 },
      { id: 'ts_8', nameEn: '16A Power Socket & Switch Box (Curing / Mixer)', nameTa: '16A பவர் சாக்கெட் பாக்ஸ்', spec: '16A Combined SS Box', brand: 'GM / Anchor', unit: 'Nos', defaultQty: 2 },
      { id: 'ts_9', nameEn: '6A 3-Pin Socket & Switch Box', nameTa: '6A சாக்கெட் பாக்ஸ்', spec: '6A Combined', brand: 'GM / Anchor', unit: 'Nos', defaultQty: 1 },
      { id: 'ts_10', nameEn: '50W / 100W LED Flood Light (Site Lighting)', nameTa: 'சைட் ஃப்ளட் லைட்', spec: 'IP66 Waterproof', brand: 'Philips / Crompton', unit: 'Nos', defaultQty: 1 },
      { id: 'ts_11', nameEn: 'GI Earth Pipe + Funnel, 8 SWG Wire & Salt/Charcoal', nameTa: 'எர்த் பைப், கம்பி & உப்பு/கரி', spec: '40mm x 6 ft GI + 8 SWG', brand: 'Standard', unit: 'Set', defaultQty: 1 },
      { id: 'ts_12', nameEn: 'PVC / GI Service Mast Pipe & Insulation Tape', nameTa: 'சர்வீஸ் பைப் & டேப்', spec: '1.5" / 2" Pipe + Steelgrip', brand: 'Finolex / Steelgrip', unit: 'Set', defaultQty: 1 }
    ]
  },
  {
    id: 'roof_concrete_pipe',
    category: 'electrical',
    phase: 'Phase 3 • RCC Slab',
    nameEn: '2. Roof Slab Concrete Piping',
    nameTa: 'ரூஃப் கான்கிரீட் பைப்பிங் (Slab Piping)',
    icon: '🏗️',
    items: [
      { id: 'rc_1', nameEn: 'Heavy Gauge FRLS PVC Conduit Pipe (20mm)', nameTa: 'ஹெவி கேஜ் PVC பைப் (20mm)', spec: '20mm (3/4") 2mm Heavy', brand: 'Modi / Avon / Finolex', unit: 'Nos', defaultQty: 0 },
      { id: 'rc_2', nameEn: 'Heavy Gauge FRLS PVC Conduit Pipe (25mm)', nameTa: 'ஹெவி கேஜ் PVC பைப் (25mm)', spec: '25mm (1") 2mm Heavy', brand: 'Modi / Avon / Finolex', unit: 'Nos', defaultQty: 0 },
      { id: 'rc_3', nameEn: 'Deep Junction Box (1-Way / 2-Way)', nameTa: 'டீப் ஜங்ஷன் பாக்ஸ் (1/2 வே)', spec: '20mm / 25mm Deep', brand: 'Modi / Avon / Precision', unit: 'Nos', defaultQty: 0 },
      { id: 'rc_4', nameEn: 'Deep Junction Box (3-Way / 4-Way)', nameTa: '4-வே டீப் ஜங்ஷன் பாக்ஸ்', spec: '20mm / 25mm Deep', brand: 'Modi / Avon / Precision', unit: 'Nos', defaultQty: 0 },
      { id: 'rc_5', nameEn: 'GI Fan Box with Rod Hook', nameTa: 'ஃபேன் பாக்ஸ் (கொக்கி)', spec: 'Octagonal Heavy GI', brand: 'Standard', unit: 'Nos', defaultQty: 0 },
      { id: 'rc_6', nameEn: 'PVC Spot / COB Downlight Concealed Box', nameTa: 'ஸ்பாட் / COB லைட் பாக்ஸ்', spec: '3" / 4" Round', brand: 'Standard', unit: 'Nos', defaultQty: 0 },
      { id: 'rc_7', nameEn: 'Long Bend (PVC)', nameTa: 'லாங் பெண்ட்', spec: '20mm / 25mm', brand: 'Modi / Avon', unit: 'Nos', defaultQty: 0 },
      { id: 'rc_8', nameEn: 'PVC Coupler / Socket', nameTa: 'கப்ளர்', spec: '20mm / 25mm', brand: 'Modi / Avon', unit: 'Nos', defaultQty: 0 },
      { id: 'rc_9', nameEn: 'AC / Chimney Slab Sleeve Pipe', nameTa: 'AC / சிம்னி ஸ்லீவ் பைப்', spec: '2" / 4" PVC Pipe', brand: 'Finolex', unit: 'Nos', defaultQty: 0 },
      { id: 'rc_10', nameEn: 'PVC Solvent Cement (Gum)', nameTa: 'PVC கம் (Solvent)', spec: '100ml / 250ml', brand: 'M-Seal / Finolex', unit: 'Nos', defaultQty: 1 },
      { id: 'rc_11', nameEn: 'GI Binding Wire', nameTa: 'பைண்டிங் கம்பி', spec: '20 SWG', brand: 'Standard', unit: 'Kg', defaultQty: 1 },
      { id: 'rc_12', nameEn: 'Insulation Tape, Paper Roll & Hacksaw Blade', nameTa: 'டேப், பேப்பர் & பிளேடு', spec: 'Box Packing', brand: 'Steelgrip / Bipico', unit: 'Set', defaultQty: 1 }
    ]
  },
  {
    id: 'concealed_electrical_pipe',
    category: 'electrical',
    phase: 'Phase 5 • Before Plastering',
    nameEn: '3. Wall Chasing & Concealed Piping',
    nameTa: 'சுவர் கார்டி & கன்சீல்டு பைப்பிங்',
    icon: '🧱',
    items: [
      { id: 'ce_1', nameEn: 'PVC Conduit Pipe (20mm Medium/Heavy)', nameTa: 'PVC பைப் (20mm)', spec: '20mm (3/4")', brand: 'Modi / Avon / Finolex', unit: 'Nos', defaultQty: 0 },
      { id: 'ce_2', nameEn: 'PVC Conduit Pipe (25mm Medium/Heavy)', nameTa: 'PVC பைப் (25mm)', spec: '25mm (1")', brand: 'Modi / Avon / Finolex', unit: 'Nos', defaultQty: 0 },
      { id: 'ce_3', nameEn: 'GI Modular Metal Box - 2M', nameTa: '2M மெட்டல் பாக்ஸ்', spec: '2 Module', brand: 'GM / Legrand / Anchor', unit: 'Nos', defaultQty: 0 },
      { id: 'ce_4', nameEn: 'GI Modular Metal Box - 3M / 4M', nameTa: '3M / 4M மெட்டல் பாக்ஸ்', spec: '3M / 4M', brand: 'GM / Legrand / Anchor', unit: 'Nos', defaultQty: 0 },
      { id: 'ce_5', nameEn: 'GI Modular Metal Box - 6M', nameTa: '6M மெட்டல் பாக்ஸ்', spec: '6 Module', brand: 'GM / Legrand / Anchor', unit: 'Nos', defaultQty: 0 },
      { id: 'ce_6', nameEn: 'GI Modular Metal Box - 8M', nameTa: '8M மெட்டல் பாக்ஸ்', spec: '8 Module', brand: 'GM / Legrand / Anchor', unit: 'Nos', defaultQty: 0 },
      { id: 'ce_7', nameEn: 'GI Modular Metal Box - 12M / 18M', nameTa: '12M / 18M மெட்டல் பாக்ஸ்', spec: '12M / 18M', brand: 'GM / Legrand / Anchor', unit: 'Nos', defaultQty: 0 },
      { id: 'ce_8', nameEn: 'MCB Distribution Board (Double Door DB)', nameTa: 'DB பாக்ஸ் (டபுள் டோர்)', spec: '8-Way / 12-Way SPN/TPN', brand: 'Havells / Legrand', unit: 'Nos', defaultQty: 1 },
      { id: 'ce_9', nameEn: 'PVC Bends & Circular Junction Boxes', nameTa: 'பெண்ட் & ஜங்ஷன் பாக்ஸ்', spec: '20mm / 25mm', brand: 'Modi / Avon', unit: 'Nos', defaultQty: 0 },
      { id: 'ce_10', nameEn: 'AC Copper & Drain Concealed Sleeve Pipe', nameTa: 'AC டிரைன் & காப்பர் பைப்', spec: '1.5" / 2" PVC + 3/4" Drain', brand: 'Finolex', unit: 'Nos', defaultQty: 0 },
      { id: 'ce_11', nameEn: 'Chicken Mesh (for Wall Chasing Plastering)', nameTa: 'கம்பி வலை (சுவர் பூச்சு)', spec: '6" Roll', brand: 'Standard', unit: 'Roll', defaultQty: 1 },
      { id: 'ce_12', nameEn: 'Steel Wire Saddle / U-Clamps & Concrete Nails', nameTa: 'கிளாம்ப் & ஆணி', spec: '20mm / 25mm', brand: 'Standard', unit: 'Pkt', defaultQty: 2 },
      { id: 'ce_13', nameEn: 'GI Fish / Draw Wire (Pre-inserted in Conduit)', nameTa: 'இழுப்பு கம்பி (Fish Wire)', spec: '18 / 20 SWG GI', brand: 'Standard', unit: 'Kg', defaultQty: 1 }
    ]
  },
  {
    id: 'wiring_pulling_earthing',
    category: 'electrical',
    phase: 'Phase 7 • After Plastering',
    nameEn: '4. Main Wiring, Earthing & Inverter Line',
    nameTa: 'ஒயரிங், எர்த் & இன்வெர்ட்டர் லைன்',
    icon: '🧵',
    items: [
      { id: 'wp_1', nameEn: 'FR/FRLS Copper Wire - 1.0 sq.mm (Light / Inverter)', nameTa: '1.0mm ஒயர் (லைட் / இன்வெர்ட்டர்)', spec: '90m Coil', brand: 'Finolex / Orbit / Polycab', unit: 'Coil', defaultQty: 0 },
      { id: 'wp_2', nameEn: 'FR/FRLS Copper Wire - 1.5 sq.mm (Points / Neutral)', nameTa: '1.5mm ஒயர் (பாயிண்ட்)', spec: '90m Coil', brand: 'Finolex / Orbit / Polycab', unit: 'Coil', defaultQty: 0 },
      { id: 'wp_3', nameEn: 'FR/FRLS Copper Wire - 2.5 sq.mm (Room Circuit)', nameTa: '2.5mm ஒயர் (சர்க்யூட்)', spec: '90m Coil', brand: 'Finolex / Orbit / Polycab', unit: 'Coil', defaultQty: 0 },
      { id: 'wp_4', nameEn: 'FR/FRLS Copper Wire - 4.0 sq.mm (AC / Geyser / Kitchen)', nameTa: '4.0mm ஒயர் (AC / கீசர்)', spec: '90m Coil', brand: 'Finolex / Orbit / Polycab', unit: 'Coil', defaultQty: 0 },
      { id: 'wp_5', nameEn: 'FR/FRLS Copper Wire - 6.0 sq.mm (Sub-Main / DB)', nameTa: '6.0mm ஒயர் (சப்-மெயின்)', spec: '90m Coil', brand: 'Finolex / Orbit / Polycab', unit: 'Coil', defaultQty: 0 },
      { id: 'wp_6', nameEn: 'Green Earthing Wire (1.0 / 1.5 sq.mm)', nameTa: 'பச்சை எர்த் ஒயர்', spec: '90m Coil', brand: 'Finolex / Orbit', unit: 'Coil', defaultQty: 0 },
      { id: 'wp_7', nameEn: 'CAT6 Internet / Wi-Fi Cable', nameTa: 'CAT6 நெட் கேபிள்', spec: 'Pure Copper', brand: 'D-Link / Finolex', unit: 'Meter', defaultQty: 0 },
      { id: 'wp_8', nameEn: 'RG6 TV Coaxial & CCTV 3+1 Cable', nameTa: 'டிவி & CCTV கேபிள்', spec: '90m Coil', brand: 'Finolex / Hikvision', unit: 'Coil', defaultQty: 0 },
      { id: 'wp_9', nameEn: 'Steel Draw Wire (Spring) & PVC Tape', nameTa: 'ஸ்பிரிங் கம்பி & டேப்', spec: '20m / 30m + Steelgrip', brand: 'Steelgrip', unit: 'Set', defaultQty: 1 }
    ]
  },
  {
    id: 'ac_solar_ev_provision',
    category: 'electrical',
    phase: 'Phase 7 • Heavy Lines',
    nameEn: '5. AC, Sump Motor, Solar & EV Provision',
    nameTa: 'AC, சம்ப் மோட்டார், சோலார் & EV பாயிண்ட்',
    icon: '🔋',
    items: [
      { id: 'ma_1', nameEn: 'Sump / Openwell Motor 20A/32A DP Switch', nameTa: 'சம்ப் மோட்டார் சுவிட்ச்', spec: '20A / 32A DP', brand: 'Havells / Legrand', unit: 'Nos', defaultQty: 0 },
      { id: 'ma_2', nameEn: '32A AC Metal Clad / Starter Box', nameTa: 'AC மெட்டல் கிளாட் / ஸ்டார்ட்டர்', spec: '32A SPN', brand: 'Legrand / Havells', unit: 'Nos', defaultQty: 0 },
      { id: 'ma_3', nameEn: 'EV Charger 16A / 32A Industrial Socket Box', nameTa: 'EV சார்ஜர் சாக்கெட் பாக்ஸ்', spec: 'IP66 Waterproof 16A/32A', brand: 'Legrand / Hensel', unit: 'Nos', defaultQty: 0 },
      { id: 'ma_4', nameEn: 'Solar DC/AC Roof Conduit & Earthing Link', nameTa: 'சோலார் பைப் & எர்த் லைன்', spec: '25mm Heavy PVC + 4mm Wire', brand: 'Finolex / Polycab', unit: 'Set', defaultQty: 0 }
    ]
  },
  {
    id: 'switch_assembly',
    category: 'electrical',
    phase: 'Phase 8 • Pre-Handover',
    nameEn: '6. Switchgear, DB Dressing & Modular Assembly',
    nameTa: 'சுவிட்ச் அசெம்பிளி & டிபி டிரஸ்ஸிங்',
    icon: '🔌',
    items: [
      { id: 'sa_1', nameEn: '6A 1-Way Modular Switch', nameTa: '6A 1-வே சுவிட்ச்', spec: '6A / 10A', brand: 'Legrand / GM / Anchor Roma', unit: 'Nos', defaultQty: 0 },
      { id: 'sa_2', nameEn: '6A 2-Way Modular Switch', nameTa: '6A 2-வே சுவிட்ச்', spec: '6A 2-Way', brand: 'Legrand / GM / Anchor Roma', unit: 'Nos', defaultQty: 0 },
      { id: 'sa_3', nameEn: '16A / 20A Power Switch', nameTa: '16A பவர் சுவிட்ச்', spec: '16A with Indicator', brand: 'Legrand / GM / Anchor Roma', unit: 'Nos', defaultQty: 0 },
      { id: 'sa_4', nameEn: '6A 3-Pin / 5-Pin Socket', nameTa: '6A சாக்கெட்', spec: '2 Module', brand: 'Legrand / GM / Anchor Roma', unit: 'Nos', defaultQty: 0 },
      { id: 'sa_5', nameEn: '6A/16A Combined Power Socket', nameTa: '16A பவர் சாக்கெட்', spec: '2 Module', brand: 'Legrand / GM / Anchor Roma', unit: 'Nos', defaultQty: 0 },
      { id: 'sa_6', nameEn: 'Step Fan Regulator (2M / 1M)', nameTa: 'ஃபேன் ரெகுலேட்டர்', spec: '5-Step Hum Free', brand: 'Legrand / GM / Anchor Roma', unit: 'Nos', defaultQty: 0 },
      { id: 'sa_7', nameEn: 'Modular Cover Plate (2M/3M/4M/6M/8M/12M)', nameTa: 'மாடுலர் பிளேட்', spec: 'Mixed Sizes (Specify in Note)', brand: 'Legrand / GM / Anchor Roma', unit: 'Nos', defaultQty: 0 },
      { id: 'sa_8', nameEn: 'Bell Push / TV / RJ45 / USB / Dummy Plate', nameTa: 'பெல் புஷ் / டிவி / டம்மி', spec: '1 Module', brand: 'Legrand / GM / Anchor Roma', unit: 'Nos', defaultQty: 0 },
      { id: 'sa_9', nameEn: '25A / 32A AC Motor Starter / DP MCB', nameTa: 'AC ஸ்டார்ட்டர் / DP MCB', spec: '2M Modular', brand: 'Legrand / Havells', unit: 'Nos', defaultQty: 0 },
      { id: 'sa_10', nameEn: '63A Isolator / Main Breaker', nameTa: '63A மெயின் ஐசோலேட்டர்', spec: '2-Pole / 4-Pole', brand: 'Havells / Legrand', unit: 'Nos', defaultQty: 1 },
      { id: 'sa_11', nameEn: '40A / 63A RCCB / ELCB (30mA)', nameTa: 'RCCB / ELCB', spec: '30mA Shock Protector', brand: 'Havells / Legrand', unit: 'Nos', defaultQty: 1 },
      { id: 'sa_12', nameEn: 'SP MCB (6A / 10A / 16A / 20A / 32A)', nameTa: 'SP MCB (லைட்/பவர்)', spec: 'C-Curve 10kA', brand: 'Havells / Legrand', unit: 'Nos', defaultQty: 0 },
      { id: 'sa_13', nameEn: 'Type-2 Surge Protection Device (SPD)', nameTa: 'சர்ஜ் புரொடெக்டர் (SPD)', spec: '2-Pole / 4-Pole DB Mount', brand: 'Havells / Legrand / Schneider', unit: 'Nos', defaultQty: 0 },
      { id: 'sa_14', nameEn: 'Box Machine Screws (1"/1.5"/2") & Cable Ties', nameTa: 'பாக்ஸ் ஸ்க்ரூ & கேபிள் டை', spec: 'Assorted', brand: 'Standard', unit: 'Pkt', defaultQty: 2 }
    ]
  },
  {
    id: 'paal_kaachu_electrical',
    category: 'electrical',
    phase: 'Phase 8 • Final Fix',
    nameEn: '7. Housewarming & Final Fixtures Fitting',
    nameTa: 'பால் காய்ச்சு பினிஷிங் (லைட், ஃபேன், கீசர்)',
    icon: '✨',
    items: [
      { id: 'pke_1', nameEn: 'LED Tube Light (Batten)', nameTa: 'LED டியூப் லைட்', spec: '20W / 24W 4ft Cool White', brand: 'Philips / Crompton / Havells', unit: 'Nos', defaultQty: 0 },
      { id: 'pke_2', nameEn: 'LED Ceiling / Panel / COB Light', nameTa: 'சீலிங் லைட் (பனல் / COB)', spec: '12W / 15W / 18W Round/Sq', brand: 'Philips / Crompton / Havells', unit: 'Nos', defaultQty: 0 },
      { id: 'pke_3', nameEn: 'Profile LED Strip & SMPS Driver', nameTa: 'ப்ரொஃபைல் LED & டிரைவர்', spec: '12V/24V Warm/Neutral', brand: 'Philips / Goldmedal', unit: 'Set', defaultQty: 0 },
      { id: 'pke_4', nameEn: 'Ceiling Fan', nameTa: 'சீலிங் ஃபேன்', spec: '1200mm (48") BLDC / High Speed', brand: 'Crompton / Havells / Atomberg', unit: 'Nos', defaultQty: 0 },
      { id: 'pke_5', nameEn: 'Wall Fan / Exhaust Fan (Bathroom & Kitchen)', nameTa: 'வால் ஃபேன் / எக்ஸாஸ்ட் ஃபேன்', spec: '6" / 8" / 9" / 16"', brand: 'Crompton / Havells', unit: 'Nos', defaultQty: 0 },
      { id: 'pke_6', nameEn: 'Storage Water Heater / Geyser', nameTa: 'வாட்டர் ஹீட்டர் (கீசர்)', spec: '15L / 25L Vertical', brand: 'Racold / AO Smith / Havells', unit: 'Nos', defaultQty: 0 },
      { id: 'pke_7', nameEn: 'Musical Calling Bell & Elevation Fancy Lights', nameTa: 'காலிங் பெல் & ஃபேன்சி லைட்', spec: 'AC Ding-Dong / Gate Pillar Light', brand: 'Anchor / GM / Philips', unit: 'Nos', defaultQty: 0 },
      { id: 'pke_8', nameEn: 'Angle / Batten Bulb Holder, Ceiling Rose & LED Bulbs', nameTa: 'பல்ப் ஹோல்டர், சீலிங் ரோஸ் & LED பல்ப்', spec: 'Brass Pin B22 / 9W', brand: 'Anchor / Philips', unit: 'Nos', defaultQty: 0 },
      { id: 'pke_9', nameEn: 'Inverter & Tubular Battery Setup', nameTa: 'இன்வெர்ட்டர் & பேட்டரி', spec: '1100VA / 1500VA + 150Ah', brand: 'Luminous / Microtek / Exide', unit: 'Set', defaultQty: 0 }
    ]
  },
  {
    id: 'eb_permanent_service',
    category: 'electrical',
    phase: 'Phase 8 • TNEB Conversion',
    nameEn: '8. Permanent TANGEDCO (TNEB) Service & Earthing',
    nameTa: 'நிரந்தர TNEB மின் இணைப்பு & எர்திங்',
    icon: '🏭',
    items: [
      { id: 'eb_1', nameEn: 'EB Main Service Cable (1-Phase)', nameTa: 'EB சர்வீஸ் கேபிள் (1-பேஸ்)', spec: '10 sq.mm 2-Core Weatherproof', brand: 'Finolex / Polycab', unit: 'Meter', defaultQty: 0 },
      { id: 'eb_2', nameEn: 'EB Main Service Cable (3-Phase)', nameTa: 'EB சர்வீஸ் கேபிள் (3-பேஸ்)', spec: '16 sq.mm 4-Core Armoured/WP', brand: 'Finolex / Polycab', unit: 'Meter', defaultQty: 0 },
      { id: 'eb_3', nameEn: 'EB Meter Board (Teak / WPVC / SMC)', nameTa: 'EB மீட்டர் போர்டு', spec: '24" x 18" / 30" x 24"', brand: 'Standard', unit: 'Nos', defaultQty: 1 },
      { id: 'eb_4', nameEn: '63A / 100A Main Switch / 4P Isolator', nameTa: 'மெயின் சுவிட்ச் / ஐசோலேட்டர்', spec: '63A / 100A', brand: 'Havells / L&T / Legrand', unit: 'Nos', defaultQty: 1 },
      { id: 'eb_5', nameEn: 'Fuse Carrier Unit (63A / 100A)', nameTa: 'பியூஸ் கேரியர்', spec: '63A Bakelite / KitKat', brand: 'Standard / L&T', unit: 'Nos', defaultQty: 3 },
      { id: 'eb_6', nameEn: '3-Phase Phase Selector / Changeover Switch', nameTa: 'பேஸ் செலக்டர் / சேஞ்ச் ஓவர்', spec: '63A 4-Pole', brand: 'Havells / L&T', unit: 'Nos', defaultQty: 0 },
      { id: 'eb_7', nameEn: 'Copper Plate / Chemical Earthing Kit', nameTa: 'காப்பர் எர்த் கிட்', spec: '1ft x 1ft Plate + Rod', brand: 'Standard', unit: 'Set', defaultQty: 1 },
      { id: 'eb_8', nameEn: '8 SWG Bare Copper Earth Wire', nameTa: '8 SWG காப்பர் எர்த் கம்பி', spec: '8 SWG Pure Copper', brand: 'Standard', unit: 'Kg', defaultQty: 2 },
      { id: 'eb_9', nameEn: '2" GI Pipe (EB Pole / Roof Mast)', nameTa: '2" GI பைப் (போல்)', spec: '2" B-Class 10 ft', brand: 'Apollo / Tata', unit: 'Nos', defaultQty: 1 },
      { id: 'eb_10', nameEn: 'Copper Lugs, Brass Glands & Ferrules', nameTa: 'லக்ஸ் & கிளாண்ட்', spec: '10 / 16 sq.mm', brand: 'Dowells', unit: 'Set', defaultQty: 1 },
      { id: 'eb_11', nameEn: 'Porcelain Shackle Insulator & D-Clamp', nameTa: 'இன்சுலேட்டர் & கிளாம்ப்', spec: 'Standard TNEB', brand: 'Standard', unit: 'Set', defaultQty: 1 },
      { id: 'eb_12', nameEn: 'Earthing Salt, Charcoal / Bentonite & Pit Chamber Cover', nameTa: 'உப்பு, கரி / பென்டோனைட் & சேம்பர் மூடி', spec: '25 Kg Pack + CI/FRP Cover', brand: 'Local', unit: 'Set', defaultQty: 1 }
    ]
  },
  {
    id: 'finishing_correction_electrical',
    category: 'electrical',
    phase: 'Phase 8 • Handover & Snagging',
    nameEn: '9. Finishing & Correction Work',
    nameTa: 'பினிஷிங் & கரெக்ஷன் வேலை',
    icon: '🔧',
    items: [
      { id: 'fce_1', nameEn: 'Modular Dummy / Blanking Plate', nameTa: 'டம்மி பிளேட்', spec: '1 Module', brand: 'Legrand / GM / Anchor Roma', unit: 'Nos', defaultQty: 0 },
      { id: 'fce_2', nameEn: 'Spare 6A / 16A Switch & Socket', nameTa: 'எக்ஸ்ட்ரா சுவிட்ச் & சாக்கெட்', spec: 'Modular', brand: 'Legrand / GM / Anchor Roma', unit: 'Nos', defaultQty: 0 },
      { id: 'fce_3', nameEn: 'Modular Cover Plate (Replacement / Extra)', nameTa: 'மாடுலர் பிளேட் (மாற்று)', spec: '2M / 3M / 4M / 6M / 8M', brand: 'Legrand / GM / Anchor Roma', unit: 'Nos', defaultQty: 0 },
      { id: 'fce_4', nameEn: 'Box Machine Screws (Long 2" / 2.5")', nameTa: 'லாங் பாக்ஸ் ஸ்க்ரூ', spec: '2" / 2.5" Plaster Gap', brand: 'Standard', unit: 'Pkt', defaultQty: 1 },
      { id: 'fce_5', nameEn: 'Spare MCB / RCCB / Indicator', nameTa: 'எக்ஸ்ட்ரா MCB / இண்டிகேட்டர்', spec: '6A - 32A', brand: 'Havells / Legrand', unit: 'Nos', defaultQty: 0 },
      { id: 'fce_6', nameEn: 'PVC Insulation Tape, Cable Ties & Saddle Clips', nameTa: 'டேப், கேபிள் டை & கிளாம்ப்', spec: 'Assorted', brand: 'Steelgrip', unit: 'Set', defaultQty: 1 },
      { id: 'fce_7', nameEn: 'Patchwork Copper Wire (1.5 / 2.5 sq.mm)', nameTa: 'பேட்ச் ஒயர்', spec: 'Cut Length', brand: 'Finolex / Orbit', unit: 'Meter', defaultQty: 0 },
      { id: 'fce_8', nameEn: 'LED Bulb / Batten Holder (Touch-up)', nameTa: 'LED பல்ப் / ஹோல்டர்', spec: '9W / B22', brand: 'Philips / Anchor', unit: 'Nos', defaultQty: 0 }
    ]
  },
  // ==================== PLUMBING SERVICES (TAMIL NADU) ====================
  {
    id: 'initial_borewell_plumbing',
    category: 'plumbing',
    phase: 'Phase 1 • Site Start',
    nameEn: '1. Initial Borewell & Underground Water Line',
    nameTa: 'ஆரம்ப போர்வெல் & அண்டர்கிரவுண்ட் தண்ணீர் லைன்',
    icon: '🚰',
    items: [
      { id: 'ib_1', nameEn: 'Borewell Column Pipe (1.25" / 1.5" UPVC/HDPE)', nameTa: 'போர்வெல் காலம் பைப்', spec: '1.25" / 1.5" V4/V6 Heavy', brand: 'Ashirvad / Finolex', unit: 'Nos', defaultQty: 0 },
      { id: 'ib_2', nameEn: 'Borewell Nylon Rope & Well Cap Clamp', nameTa: 'நைலான் கயிறு & போர் கேப்', spec: '12mm Rope + GI Clamp', brand: 'Standard', unit: 'Set', defaultQty: 1 },
      { id: 'ib_3', nameEn: 'Underground Delivery Pipe (Bore to Sump/Site)', nameTa: 'அண்டர்கிரவுண்ட் டெலிவரி பைப்', spec: '1.25" / 1.5" UPVC Sch 40/80', brand: 'Ashirvad / Finolex', unit: 'Nos', defaultQty: 0 },
      { id: 'ib_4', nameEn: 'Non-Return Valve (NRV) & Brass Gate/Ball Valve', nameTa: 'NRV & பால் வால்வ்', spec: '1.25" / 1.5" Brass', brand: 'Zoloto / Leader', unit: 'Nos', defaultQty: 1 },
      { id: 'ib_5', nameEn: 'Site Curing Tap / Bib Cock & Hose Nipple', nameTa: 'கியூரிங் டேப் & ஹோஸ்', spec: '1/2" / 3/4"', brand: 'Standard', unit: 'Nos', defaultQty: 1 },
      { id: 'ib_6', nameEn: 'UPVC Solvent Cement & Teflon Tape', nameTa: 'UPVC கம் & டெஃப்லான் டேப்', spec: '250ml + Tape', brand: 'Ashirvad', unit: 'Set', defaultQty: 1 }
    ]
  },
  {
    id: 'underground_drainage_septic',
    category: 'plumbing',
    phase: 'Phase 2 • Foundation & Plinth',
    nameEn: '2. Underground Drainage, Chamber & Septic Line',
    nameTa: 'அண்டர்கிரவுண்ட் டிரைனேஜ் & செப்டிக் டேங்க்',
    icon: '🕳️',
    items: [
      { id: 'ug_1', nameEn: 'Heavy PVC / SWR Pipe - 4" (110mm)', nameTa: '4" ஹெவி PVC பைப்', spec: '6 Kg/cm² or SWR Type B', brand: 'Finolex / Astral / Ashirvad', unit: 'Nos', defaultQty: 0 },
      { id: 'ug_2', nameEn: 'Heavy PVC / SWR Pipe - 6" (160mm)', nameTa: '6" மெயின் டிரைனேஜ் பைப்', spec: '6 Kg/cm² / SWR Type B', brand: 'Finolex / Astral', unit: 'Nos', defaultQty: 0 },
      { id: 'ug_3', nameEn: '4" / 6" Bend (45° & 87.5°)', nameTa: '4" / 6" பெண்ட்', spec: '110mm / 160mm', brand: 'Finolex / Astral', unit: 'Nos', defaultQty: 0 },
      { id: 'ug_4', nameEn: '4" / 6" Single Tee & Y-Tee', nameTa: 'டீ & Y-டீ', spec: '110mm / 160mm', brand: 'Finolex / Astral', unit: 'Nos', defaultQty: 0 },
      { id: 'ug_5', nameEn: 'Door Bend / Inspection Tee', nameTa: 'டோர் பெண்ட் (கிளீனிங்)', spec: '4" / 6" with Cap', brand: 'Finolex / Astral', unit: 'Nos', defaultQty: 0 },
      { id: 'ug_6', nameEn: 'Gully Trap (GT) / Grease Trap', nameTa: 'கல்லி ட்ராப்', spec: '4" x 4" Square', brand: 'Finolex / Astral', unit: 'Nos', defaultQty: 0 },
      { id: 'ug_7', nameEn: 'PVC / FRP Manhole Chamber Cover', nameTa: 'சேம்பர் மூடி', spec: '12"x12" / 18"x18" Heavy', brand: 'Standard', unit: 'Nos', defaultQty: 0 },
      { id: 'ug_8', nameEn: 'Septic Tank Vent Pipe & Vent Cowl', nameTa: 'செப்டிக் டேங்க் வென்ட் பைப்', spec: '4" PVC + Cowl Cap', brand: 'Finolex', unit: 'Set', defaultQty: 1 },
      { id: 'ug_9', nameEn: 'PVC Solvent Cement (Heavy)', nameTa: 'PVC கம்', spec: '250ml / 500ml', brand: 'Finolex / M-Seal', unit: 'Nos', defaultQty: 2 }
    ]
  },
  {
    id: 'bathroom_plumbing',
    category: 'plumbing',
    phase: 'Phase 5 • Before Plastering',
    nameEn: '3. Bathroom Concealed CPVC & SWR Piping',
    nameTa: 'பாத்ரூம் கன்சீல்டு CPVC & SWR பைப்பிங்',
    icon: '🚿',
    items: [
      { id: 'bp_1', nameEn: 'CPVC Pipe (Hot & Cold)', nameTa: 'CPVC பைப் (3/4")', spec: '3/4" (20mm) SDR 11', brand: 'Ashirvad / Finolex / Astral', unit: 'Nos', defaultQty: 0 },
      { id: 'bp_2', nameEn: 'CPVC Pipe (Main Line)', nameTa: 'CPVC பைப் (1")', spec: '1" (25mm) SDR 11', brand: 'Ashirvad / Finolex / Astral', unit: 'Nos', defaultQty: 0 },
      { id: 'bp_3', nameEn: 'CPVC Elbow 90° / 45°', nameTa: 'CPVC எல்போ', spec: '3/4" / 1"', brand: 'Ashirvad / Finolex', unit: 'Nos', defaultQty: 0 },
      { id: 'bp_4', nameEn: 'CPVC Tee & Reducer', nameTa: 'CPVC டீ & ரெடியூசர்', spec: '3/4" / 1"', brand: 'Ashirvad / Finolex', unit: 'Nos', defaultQty: 0 },
      { id: 'bp_5', nameEn: 'CPVC Brass Elbow (Female)', nameTa: 'பிராஸ் எல்போ', spec: '3/4" x 1/2" Brass', brand: 'Ashirvad / Finolex', unit: 'Nos', defaultQty: 0 },
      { id: 'bp_6', nameEn: 'CPVC Brass Tee (Female)', nameTa: 'பிராஸ் டீ', spec: '3/4" x 1/2" Brass', brand: 'Ashirvad / Finolex', unit: 'Nos', defaultQty: 0 },
      { id: 'bp_7', nameEn: 'CPVC MTA / FTA / Union', nameTa: 'MTA / FTA / யூனியன்', spec: '3/4" / 1"', brand: 'Ashirvad / Finolex', unit: 'Nos', defaultQty: 0 },
      { id: 'bp_8', nameEn: 'Concealed Diverter / Wall Mixer Body / Stop Cock', nameTa: 'கன்சீல்டு டைவர்டர் / ஸ்டாப் காக்', spec: '1/2" / 3/4" Heavy Brass', brand: 'Jaquar / Parryware / Hindware', unit: 'Nos', defaultQty: 0 },
      { id: 'bp_9', nameEn: 'Concealed Flush Cistern Tank', nameTa: 'கன்சீல்டு ஃப்ளஷ் டேங்க்', spec: 'Slim Wall Hung', brand: 'Jaquar / Geberit / Parryware', unit: 'Nos', defaultQty: 0 },
      { id: 'bp_10', nameEn: 'SWR / PVC Drainage Pipe - 4" & 2.5"/3"', nameTa: '4" & 3" SWR பைப்', spec: '110mm / 75mm / 90mm', brand: 'Finolex / Astral', unit: 'Nos', defaultQty: 0 },
      { id: 'bp_11', nameEn: 'Nahani Trap (Floor Trap) & P-Trap / S-Trap', nameTa: 'நஹானி ட்ராப் & P-ட்ராப்', spec: '4" x 3" / 4" Closet', brand: 'Finolex / Astral', unit: 'Nos', defaultQty: 0 },
      { id: 'bp_12', nameEn: 'SWR Elbow / Tee / Door Bend', nameTa: 'SWR எல்போ / டோர் பெண்ட்', spec: '4" / 3"', brand: 'Finolex / Astral', unit: 'Nos', defaultQty: 0 },
      { id: 'bp_13', nameEn: 'CPVC End Caps, Reducing Bush & Isolation Ball Valve', nameTa: 'எண்ட் கேப், ரெடியூசர் & பால் வால்வ்', spec: '3/4" / 1" Concealed Control', brand: 'Ashirvad / Astral', unit: 'Nos', defaultQty: 0 },
      { id: 'bp_14', nameEn: 'CPVC & PVC Solvent Cement', nameTa: 'CPVC & PVC கம்', spec: '100ml / 250ml', brand: 'Ashirvad / M-Seal', unit: 'Nos', defaultQty: 2 },
      { id: 'bp_15', nameEn: 'PTFE Teflon Tape, Pipe Clamps & Dummy Plugs', nameTa: 'டெஃப்லான் டேப், கிளாம்ப் & டம்மி பிளக்', spec: '1/2" Testing Plugs', brand: 'Standard', unit: 'Set', defaultQty: 1 }
    ]
  },
  {
    id: 'kitchen_utility_plumbing',
    category: 'plumbing',
    phase: 'Phase 5 • Before Plastering',
    nameEn: '4. Kitchen, Utility & Balcony Plumbing',
    nameTa: 'கிச்சன், வாஷிங் ஏரியா & பால்கனி பிளம்பிங்',
    icon: '🍽️',
    items: [
      { id: 'ku_1', nameEn: 'CPVC Pipe (3/4" Cold/Hot Sink Line)', nameTa: 'CPVC பைப் (கிச்சன் லைன்)', spec: '3/4" SDR 11', brand: 'Ashirvad / Finolex', unit: 'Nos', defaultQty: 0 },
      { id: 'ku_2', nameEn: 'CPVC Brass Elbow (Sink / RO / Washing Machine)', nameTa: 'பிராஸ் எல்போ (சிங்க் / RO)', spec: '3/4" x 1/2"', brand: 'Ashirvad / Finolex', unit: 'Nos', defaultQty: 0 },
      { id: 'ku_3', nameEn: 'PVC Waste Pipe (2" / 2.5") for Sink & Washer', nameTa: '2" / 2.5" சிங்க் & வாஷர் பைப்', spec: '50mm / 63mm / 75mm', brand: 'Finolex / Astral', unit: 'Nos', defaultQty: 0 },
      { id: 'ku_4', nameEn: 'Kitchen Sink (SS / Quartz) & Strainer Waste Coupling', nameTa: 'கிச்சன் சிங்க் & வேஸ்ட் கப்ளிங்', spec: 'Single / Double Bowl', brand: 'Nirali / Carysil / Franke', unit: 'Set', defaultQty: 0 },
      { id: 'ku_5', nameEn: 'Sink Bottle Trap / Multi-Floor Trap', nameTa: 'சிங்க் பாட்டில் ட்ராப்', spec: '32mm / 40mm', brand: 'Jaquar / Parryware', unit: 'Nos', defaultQty: 0 },
      { id: 'ku_6', nameEn: 'Swan Neck Sink Cock / Pull-Out Kitchen Mixer', nameTa: 'சிங்க் டேப் (ஸ்வான் நெக்)', spec: '1/2" CP Brass', brand: 'Jaquar / Parryware', unit: 'Nos', defaultQty: 0 },
      { id: 'ku_7', nameEn: 'Balcony Rainwater Outlet Pipe & Dome Jali', nameTa: 'பால்கனி மழைநீர் பைப் & ஜல்லி', spec: '3" / 4" PVC + SS Jali', brand: 'Finolex', unit: 'Set', defaultQty: 0 }
    ]
  },
  {
    id: 'terrace_tank_borewell_sump',
    category: 'plumbing',
    phase: 'Phase 7 • Terrace & RWH',
    nameEn: '5. Terrace Tank, Sump Pump & Rainwater Harvesting',
    nameTa: 'மாடி டேங்க், சம்ப் மோட்டார் & மழைநீர் சேகரிப்பு',
    icon: '💧',
    items: [
      { id: 'tt_1', nameEn: 'Overhead Water Tank (Triple Layer)', nameTa: 'மாடி வாட்டர் டேங்க்', spec: '1000L / 1500L / 2000L', brand: 'Sintex / Vectus / Ashirvad', unit: 'Nos', defaultQty: 1 },
      { id: 'tt_2', nameEn: 'UPVC Schedule 40/80 Pipe (1" / 1.25" / 1.5")', nameTa: 'UPVC டேங்க் & ரைசர் பைப்', spec: '1" / 1.25" / 1.5"', brand: 'Ashirvad / Finolex / Astral', unit: 'Nos', defaultQty: 0 },
      { id: 'tt_3', nameEn: 'UPVC Elbow, Tee, Union & Tank Nipple', nameTa: 'UPVC எல்போ, டீ, யூனியன் & டேங்க் நிப்பிள்', spec: '1" / 1.25" / 1.5"', brand: 'Ashirvad / Finolex', unit: 'Nos', defaultQty: 0 },
      { id: 'tt_4', nameEn: 'Ball Valve / Gate Valve (Brass / UPVC)', nameTa: 'பால் வால்வ் / கேட் வால்வ்', spec: '1" / 1.25" / 1.5"', brand: 'Zoloto / Ashirvad', unit: 'Nos', defaultQty: 0 },
      { id: 'tt_5', nameEn: 'Non-Return Valve (NRV) & Sump Foot Valve', nameTa: 'NRV & சம்ப் ஃபுட் வால்வ்', spec: '1" / 1.25" Brass', brand: 'Zoloto / Leader', unit: 'Nos', defaultQty: 0 },
      { id: 'tt_6', nameEn: 'Tank Float Valve (Auto Cut-off Ball Cock)', nameTa: 'டேங்க் ஃப்ளோட் வால்வ்', spec: '1" Heavy Brass', brand: 'Standard', unit: 'Nos', defaultQty: 1 },
      { id: 'tt_7', nameEn: 'Borewell Column Pipe & Nylon Rope', nameTa: 'போர்வெல் காலம் பைப் & கயிறு', spec: '1.25" / 1.5" V4/V6', brand: 'Ashirvad / Finolex', unit: 'Nos', defaultQty: 0 },
      { id: 'tt_8', nameEn: 'Terrace Air Vent Loop Pipe & Tank Overflow/Scour Pipe', nameTa: 'டேங்க் ஏர் வென்ட் & ஓவர்ஃப்ளோ பைப்', spec: '1" UPVC + Mosquito Mesh', brand: 'Ashirvad / Finolex', unit: 'Set', defaultQty: 1 },
      { id: 'tt_9', nameEn: 'Rainwater Harvesting (RWH) 4" Pipe, Filter & Leaf Guard Dome', nameTa: 'மழைநீர் சேகரிப்பு பைப் & ஃபில்டர்', spec: '4" PVC + RWH Filter', brand: 'Finolex', unit: 'Set', defaultQty: 0 },
      { id: 'tt_10', nameEn: 'UPVC Solvent Cement & Teflon Tape', nameTa: 'UPVC கம் & டெஃப்லான் டேப்', spec: '250ml + Tape', brand: 'Ashirvad', unit: 'Set', defaultQty: 1 }
    ]
  },
  {
    id: 'paal_kaachu_plumbing',
    category: 'plumbing',
    phase: 'Phase 8 • Final Fix',
    nameEn: '6. Housewarming Sanitary & CP Fittings',
    nameTa: 'பால் காய்ச்சு சானிட்டரி & டேப் பினிஷிங்',
    icon: '🚰',
    items: [
      { id: 'pkp_1', nameEn: 'EWC / Indian Closet (Pan), Flush Tank & Flush Plate', nameTa: 'டாய்லெட் கமோட் (EWC) & ஃப்ளஷ் பிளேட்', spec: 'Wall Hung / Floor Mount', brand: 'Parryware / Hindware / Jaquar', unit: 'Set', defaultQty: 0 },
      { id: 'pkp_2', nameEn: 'Wash Basin & Pedestal', nameTa: 'வாஷ் பேசின்', spec: 'Wall Hung / Table Top', brand: 'Parryware / Hindware / Jaquar', unit: 'Nos', defaultQty: 0 },
      { id: 'pkp_3', nameEn: 'Angle Cock (Single & Dual-Flow Brass CP)', nameTa: 'ஆங்கிள் காக் (சிங்கிள் / 2-வே)', spec: '1/2" Heavy CP', brand: 'Jaquar / Parryware / Hindware', unit: 'Nos', defaultQty: 0 },
      { id: 'pkp_4', nameEn: 'Pillar Cock / Bib Cock (2-in-1 / Long Body)', nameTa: 'பில்லர் காக் / பைப் டேப்', spec: '1/2" Heavy CP', brand: 'Jaquar / Parryware', unit: 'Nos', defaultQty: 0 },
      { id: 'pkp_5', nameEn: 'Health Faucet with Flexible SS Hose', nameTa: 'ஹெல்த் ஃபாசெட் (ஜெட்)', spec: '1m / 1.2m SS/ABS', brand: 'Jaquar / Parryware', unit: 'Set', defaultQty: 0 },
      { id: 'pkp_6', nameEn: 'Wall Mixer / Diverter Plate, Spout & Overhead Shower', nameTa: 'வால் மிக்சர் / டைவர்டர், ஸ்பவுட் & ஷவர்', spec: 'CP Brass Set', brand: 'Jaquar / Parryware', unit: 'Set', defaultQty: 0 },
      { id: 'pkp_7', nameEn: 'Braided Connection Hose (18" / 24")', nameTa: 'கனெக்ஷன் ஹோஸ்', spec: '18" / 24" SS', brand: 'Standard', unit: 'Nos', defaultQty: 0 },
      { id: 'pkp_8', nameEn: 'Wash Basin Waste Coupling & Waste Pipe', nameTa: 'வேஸ்ட் கப்ளிங் & பைப்', spec: '32mm Full Thread', brand: 'Standard', unit: 'Set', defaultQty: 0 },
      { id: 'pkp_9', nameEn: 'Towel Rod, Soap Dish, Mirror & Corner Shelf', nameTa: 'டவல் ராடு, சோப் டிஷ் & கண்ணாடி', spec: 'SS 304 Grade', brand: 'Standard', unit: 'Set', defaultQty: 0 },
      { id: 'pkp_10', nameEn: 'White Cement & Silicone Sealant', nameTa: 'ஒயிட் சிமெண்ட் & சிலிகான்', spec: '1 Kg + Tube', brand: 'Birla White / Wacker', unit: 'Set', defaultQty: 1 }
    ]
  },
  {
    id: 'finishing_correction_plumbing',
    category: 'plumbing',
    phase: 'Phase 8 • Handover & Snagging',
    nameEn: '7. Finishing & Correction Work',
    nameTa: 'பினிஷிங் & கரெக்ஷன் வேலை',
    icon: '🔧',
    items: [
      { id: 'fcp_1', nameEn: 'CP / Brass Extension Nipple (1" / 1.5" / 2")', nameTa: 'எக்ஸ்டென்ஷன் நிப்பிள்', spec: '1/2" Tile Gap Fix', brand: 'Standard', unit: 'Nos', defaultQty: 0 },
      { id: 'fcp_2', nameEn: 'Braided Connection Hose (18" / 24" / 36")', nameTa: 'கனெக்ஷன் ஹோஸ்', spec: 'SS Braided', brand: 'Standard', unit: 'Nos', defaultQty: 0 },
      { id: 'fcp_3', nameEn: 'PTFE Teflon Tape & M-Seal / Epoxy Putty', nameTa: 'டெஃப்லான் டேப் & M-சீல்', spec: 'Leak Arrest Pack', brand: 'M-Seal / Standard', unit: 'Set', defaultQty: 2 },
      { id: 'fcp_4', nameEn: 'Spare Angle Cock / Health Faucet Washer & Gasket', nameTa: 'ஆங்கிள் காக் / வாஷர்', spec: '1/2" Rubber/Silicone', brand: 'Jaquar / Standard', unit: 'Nos', defaultQty: 0 },
      { id: 'fcp_5', nameEn: 'White Cement & Clear Silicone Sealant', nameTa: 'ஒயிட் சிமெண்ட் & சிலிகான்', spec: 'Touch-up Seal', brand: 'Birla White / Wacker', unit: 'Set', defaultQty: 1 },
      { id: 'fcp_6', nameEn: 'SS Floor Trap Jali / Cockroach Trap Cover', nameTa: 'SS ஜல்லி / காக்ரோச் ட்ராப்', spec: '4" / 5" Square/Round', brand: 'Standard', unit: 'Nos', defaultQty: 0 },
      { id: 'fcp_7', nameEn: 'CPVC / UPVC Repair Coupler & Solvent Gum', nameTa: 'ரிப்பேர் கப்ளர் & கம்', spec: '3/4" / 1" + 100ml', brand: 'Ashirvad', unit: 'Set', defaultQty: 0 }
    ]
  }
];

function ensureTemplatesFile() {
  const dataDir = path.dirname(TEMPLATES_PATH);
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  if (!fs.existsSync(TEMPLATES_PATH)) {
    fs.writeFileSync(TEMPLATES_PATH, JSON.stringify({ stages: DEFAULT_STAGES }, null, 2), 'utf-8');
  }
}

function getTemplates() {
  ensureTemplatesFile();
  try {
    const raw = fs.readFileSync(TEMPLATES_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed.stages) && parsed.stages.length > 0) {
      return parsed.stages;
    }
  } catch (err) {
    console.warn('[ArasanMaterials] Failed reading templates JSON, falling back to defaults:', err.message);
  }
  return DEFAULT_STAGES;
}

function saveStageItems(stageId, items) {
  if (!stageId || !Array.isArray(items)) {
    return { success: false, error: 'stageId and items array are required.' };
  }
  const stages = getTemplates();
  const idx = stages.findIndex(s => s.id === stageId);
  if (idx === -1) {
    return { success: false, error: `Unknown stageId: ${stageId}` };
  }
  stages[idx].items = items.map((it, i) => ({
    id: String(it.id || `${stageId}_custom_${Date.now()}_${i}`),
    nameEn: String(it.nameEn || it.name || '').trim(),
    nameTa: String(it.nameTa || '').trim(),
    spec: String(it.spec || '').trim(),
    brand: String(it.brand || '').trim(),
    unit: String(it.unit || 'Nos').trim(),
    defaultQty: Number(it.defaultQty) || 0
  })).filter(it => it.nameEn.length > 0);

  ensureTemplatesFile();
  fs.writeFileSync(TEMPLATES_PATH, JSON.stringify({ stages }, null, 2), 'utf-8');
  return { success: true, stage: stages[idx], stages };
}

function createStage({ nameEn, nameTa, icon, category, items }) {
  const cleanEn = String(nameEn || '').trim();
  if (!cleanEn) {
    return { success: false, error: 'Service/Stage nameEn is required.' };
  }
  const stages = getTemplates();
  const slug = cleanEn.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'custom_service';
  let id = slug;
  let counter = 1;
  while (stages.some(s => s.id === id)) {
    id = `${slug}_${counter++}`;
  }
  const cleanCat = String(category || 'electrical').toLowerCase() === 'plumbing' ? 'plumbing' : 'electrical';
  const newStage = {
    id,
    category: cleanCat,
    nameEn: cleanEn,
    nameTa: String(nameTa || '').trim(),
    icon: String(icon || (cleanCat === 'plumbing' ? '🚿' : '⚡')).trim(),
    items: Array.isArray(items) ? items : []
  };
  stages.push(newStage);
  ensureTemplatesFile();
  fs.writeFileSync(TEMPLATES_PATH, JSON.stringify({ stages }, null, 2), 'utf-8');
  return { success: true, stage: newStage, stages };
}

function updateStage(stageId, { nameEn, nameTa, icon, category }) {
  if (!stageId) {
    return { success: false, error: 'stageId is required.' };
  }
  const stages = getTemplates();
  const idx = stages.findIndex(s => s.id === stageId);
  if (idx === -1) {
    return { success: false, error: `Unknown stageId: ${stageId}` };
  }
  if (nameEn !== undefined && String(nameEn).trim()) {
    stages[idx].nameEn = String(nameEn).trim();
  }
  if (nameTa !== undefined) {
    stages[idx].nameTa = String(nameTa).trim();
  }
  if (icon !== undefined && String(icon).trim()) {
    stages[idx].icon = String(icon).trim();
  }
  if (category !== undefined) {
    stages[idx].category = String(category).toLowerCase() === 'plumbing' ? 'plumbing' : 'electrical';
  }
  ensureTemplatesFile();
  fs.writeFileSync(TEMPLATES_PATH, JSON.stringify({ stages }, null, 2), 'utf-8');
  return { success: true, stage: stages[idx], stages };
}

function deleteStage(stageId) {
  if (!stageId) {
    return { success: false, error: 'stageId is required.' };
  }
  const stages = getTemplates();
  if (stages.length <= 1) {
    return { success: false, error: 'Cannot delete the last remaining service stage.' };
  }
  const nextStages = stages.filter(s => s.id !== stageId);
  if (nextStages.length === stages.length) {
    return { success: false, error: `Unknown stageId: ${stageId}` };
  }
  ensureTemplatesFile();
  fs.writeFileSync(TEMPLATES_PATH, JSON.stringify({ stages: nextStages }, null, 2), 'utf-8');
  return { success: true, deletedStageId: stageId, stages: nextStages };
}

function generateMaterialPdfBuffer({ siteName, stageNameEn, stageNameTa, customerName, customerPhone, dateStr, notes, language, items, pageImages }) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: 36, autoFirstPage: false });
      const chunks = [];
      doc.on('data', c => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      // If crisp rendered A4 page images were supplied by browser canvas (with native Tamil+English), embed them directly!
      if (Array.isArray(pageImages) && pageImages.length > 0) {
        for (const base64OrBuf of pageImages) {
          const imgBuf = Buffer.isBuffer(base64OrBuf)
            ? base64OrBuf
            : Buffer.from(String(base64OrBuf).replace(/^data:image\/\w+;base64,/, ''), 'base64');
          doc.addPage({ size: 'A4', margin: 0 });
          doc.image(imgBuf, 0, 0, { width: 595.28, height: 841.89 });
        }
        doc.end();
        return;
      }

      // Fallback native PDFKit rendering (English) when called without browser canvas images
      doc.addPage({ size: 'A4', margin: 36 });
      doc.rect(0, 0, 595.28, 78).fill('#0f172a');
      doc.fillColor('#facc15').fontSize(18).font('Helvetica-Bold').text('ARASAN ELECTRICAL & PLUMBING', 36, 20);
      doc.fillColor('#e2e8f0').fontSize(10).font('Helvetica').text('Material Requirement List (Quantity Schedule)', 36, 44);
      doc.fillColor('#94a3b8').fontSize(9).text(`Date: ${dateStr || '-'}`, 440, 24, { align: 'right', width: 119 });

      let y = 96;
      doc.fillColor('#0f172a').fontSize(10).font('Helvetica-Bold');
      doc.text(`Site: ${siteName || '-'}`, 36, y);
      doc.text(`Work Stage: ${stageNameEn || '-'}`, 310, y);
      y += 18;
      doc.font('Helvetica').fillColor('#334155');
      doc.text(`Customer / Eng: ${customerName || '-'}`, 36, y);
      doc.text(`Phone: ${customerPhone || '-'}`, 310, y);
      if (notes) {
        y += 18;
        doc.text(`Notes: ${notes}`, 36, y, { width: 523 });
      }
      y += 24;

      // Table Header
      doc.rect(36, y, 523, 22).fill('#1e293b');
      doc.fillColor('#ffffff').fontSize(9).font('Helvetica-Bold');
      doc.text('#', 42, y + 6, { width: 24 });
      doc.text('Material Name', 68, y + 6, { width: 205 });
      doc.text('Size / Spec', 276, y + 6, { width: 115 });
      doc.text('Brand', 394, y + 6, { width: 95 });
      doc.text('Qty', 492, y + 6, { width: 60, align: 'right' });
      y += 24;

      doc.font('Helvetica').fontSize(9);
      (items || []).forEach((item, idx) => {
        if (y > 770) {
          doc.addPage({ size: 'A4', margin: 36 });
          y = 40;
        }
        if (idx % 2 === 1) {
          doc.rect(36, y - 2, 523, 20).fill('#f8fafc');
        }
        doc.fillColor('#0f172a');
        doc.text(String(idx + 1), 42, y + 3, { width: 24 });
        doc.text(item.nameEn || '-', 68, y + 3, { width: 205 });
        doc.fillColor('#334155').text(item.spec || '-', 276, y + 3, { width: 115 });
        doc.text(item.brand || '-', 394, y + 3, { width: 95 });
        doc.fillColor('#0f172a').font('Helvetica-Bold').text(`${item.qty} ${item.unit || 'Nos'}`, 492, y + 3, { width: 60, align: 'right' });
        doc.font('Helvetica');
        y += 20;
      });

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

async function logMaterialQuotationToSheet(entry) {
  try {
    if (!googleDriveService.isConfigured()) {
      return { success: false, error: 'Google Drive/Sheets not configured' };
    }
    const headers = [
      'Date', 'Site_Name', 'Work_Stage', 'Customer_Name', 'Customer_Phone',
      'Language', 'Total_Items', 'Drive_PDF_Link', 'WhatsApp_Status', 'Notes', 'Logged_At',
      'Record_ID', 'Status', 'Payload_JSON'
    ];
    await googleDriveService.ensureSheetTab('Material_Quotations_Log', headers);
    const token = await googleDriveService.getAccessToken();
    const row = [
      entry.dateStr || '',
      entry.siteName || '',
      entry.stageNameEn || '',
      entry.customerName || '-',
      entry.customerPhone || '-',
      entry.language || 'bilingual',
      String(entry.totalItems || 0),
      entry.driveUrl || '-',
      entry.whatsappStatus || '-',
      entry.notes || '-',
      new Date().toISOString(),
      entry.recordId || '',
      entry.status || 'sent',
      entry.payloadJson || ''
    ];
    const body = JSON.stringify({ values: [row] });
    await googleDriveService._makeHttpRequest(
      `https://sheets.googleapis.com/v4/spreadsheets/${ARASAN_SHEET_ID}/values/Material_Quotations_Log!A:N:append?valueInputOption=USER_ENTERED`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body)
        }
      },
      body
    );
    return { success: true };
  } catch (err) {
    console.warn('[ArasanMaterials] Sheet logging failed:', err.message);
    return { success: false, error: err.message };
  }
}

async function submitMaterialQuotation(payload, { sendBotMessage, sock, isDummyPhoneNumber }) {
  const quotationType = String(payload.quotationType || 'Electrical').toLowerCase() === 'plumbing' ? 'Plumbing' : 'Electrical';
  const billNumber = String(payload.billNumber || 'Bill #1').trim();
  const siteName = String(payload.siteName || 'General Site').trim();
  const stageId = String(payload.stageId || '').trim();
  const stageNameEn = String(payload.stageNameEn || payload.stageId || 'Material List').trim();
  const stageNameTa = String(payload.stageNameTa || '').trim();
  const customerName = String(payload.customerName || '').trim();
  const customerPhone = String(payload.customerPhone || '').trim();
  const dateStr = String(payload.dateStr || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })).trim();
  const notes = String(payload.notes || '').trim();
  const language = payload.language === 'en' ? 'en' : 'bilingual';
  const items = Array.isArray(payload.items) ? payload.items.filter(i => Number(i.qty) > 0) : [];
  const pageImages = Array.isArray(payload.pageImages) ? payload.pageImages : [];

  if (items.length === 0) {
    return { success: false, error: 'Please enter quantity > 0 for at least one material item.' };
  }

  // 1. Generate A4 PDF buffer
  const pdfBuffer = await generateMaterialPdfBuffer({
    siteName, stageNameEn, stageNameTa, customerName, customerPhone, dateStr, notes, language, items, pageImages
  });

  const safeSite = siteName.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 35);
  const safeStage = stageNameEn.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 35);
  const safeBill = billNumber.replace(/[^a-zA-Z0-9]+/g, '');
  const pdfFileName = `${dateStr}_${safeSite}_${quotationType}_${safeBill}_${safeStage}_Materials.pdf`;

  // 2. Upload PDF to Google Drive (Arasan electrical & plumbing -> Site -> Material_Quotations)
  let driveUrl = '';
  let driveFileId = '';
  if (googleDriveService.isConfigured()) {
    try {
      const folder = await googleDriveService.getOrCreateSiteFolder(siteName, 'Material_Quotations');
      const uploaded = await googleDriveService.uploadFile(pdfBuffer, pdfFileName, 'application/pdf', folder.folderId || '1kFr-vNqFYDBbraiu11YD1Marn2siMcFo');
      driveUrl = (uploaded && uploaded.webViewLink) || folder.webViewLink || '';
      driveFileId = (uploaded && uploaded.id) || '';
    } catch (driveErr) {
      console.warn('[ArasanMaterials] Drive upload error:', driveErr.message);
    }
  }

  // 3. Send Scan-Style Image(s) to Customer via WhatsApp Bot
  let whatsappStatus = 'not_requested';
  let targetJid = null;
  if (customerPhone) {
    if (customerPhone.endsWith('@g.us') || customerPhone.endsWith('@s.whatsapp.net')) {
      targetJid = customerPhone;
    } else {
      let cleanDigits = customerPhone.replace(/\D/g, '');
      if (cleanDigits.length === 10) cleanDigits = '91' + cleanDigits;
      if (cleanDigits.length >= 10) {
        if (isDummyPhoneNumber && isDummyPhoneNumber(cleanDigits)) {
          whatsappStatus = 'simulated_dummy_blocked';
        } else {
          targetJid = `${cleanDigits}@s.whatsapp.net`;
        }
      } else {
        whatsappStatus = 'invalid_phone';
      }
    }

    if (targetJid) {
      if (!sock || typeof sendBotMessage !== 'function') {
        whatsappStatus = 'bot_offline';
      } else if (pageImages.length === 0) {
        whatsappStatus = 'no_image_provided';
      } else {
        try {
          for (let i = 0; i < pageImages.length; i++) {
            const imgBuf = Buffer.from(String(pageImages[i]).replace(/^data:image\/\w+;base64,/, ''), 'base64');
            const caption = i === 0
              ? `⚡🔧 *Arasan ${quotationType}*\n📋 *${quotationType} Material List (${billNumber})*\n🏗️ *Site:* ${siteName}\n🛠️ *Work:* ${stageNameEn}${stageNameTa && language === 'bilingual' ? ` (${stageNameTa})` : ''}\n📅 *Date:* ${dateStr}\n📦 *Total Items:* ${items.length}${notes ? `\n📝 *Note:* ${notes}` : ''}`
              : `📄 Page ${i + 1} of ${pageImages.length} — ${siteName} (${billNumber})`;
            await sendBotMessage(sock, targetJid, { image: imgBuf, caption });
          }
          whatsappStatus = 'sent';
        } catch (waErr) {
          console.error('[ArasanMaterials] WhatsApp send failed:', waErr.message);
          whatsappStatus = `failed: ${waErr.message}`;
        }
      }
    }
  }

  // 4. Auto-remember site contact (contractor name & phone) for future dropdown selection
  if (siteName && (customerName || customerPhone)) {
    saveSiteContact({ siteName, engineerName: customerName, phone: customerPhone, status: 'On Going' });
  }

  // 5. Save to Server History (for Re-Edit / Re-Send later)
  const savedHist = saveQuotationRecord({
    id: payload.draftId || undefined,
    status: 'sent',
    billNumber,
    quotationType,
    siteName,
    stageId,
    stageNameEn,
    stageNameTa,
    customerName,
    customerPhone,
    dateStr,
    notes,
    language,
    items,
    driveUrl,
    pdfFileName,
    whatsappStatus
  });

  // 6. Log to Google Sheet (Material_Quotations_Log with Payload_JSON for permanent persistence across Render restarts)
  const sheetRes = await logMaterialQuotationToSheet({
    dateStr,
    siteName,
    stageNameEn: `[${quotationType} | ${billNumber}] ${stageNameEn}`,
    customerName,
    customerPhone,
    language,
    totalItems: items.length,
    driveUrl,
    whatsappStatus,
    notes,
    recordId: savedHist.record ? savedHist.record.id : '',
    status: 'sent',
    payloadJson: savedHist.record ? JSON.stringify(savedHist.record) : ''
  });

  return {
    success: true,
    recordId: savedHist.record ? savedHist.record.id : null,
    pdfFileName,
    driveUrl,
    driveFileId,
    whatsappStatus,
    targetJid,
    sheetLogged: Boolean(sheetRes && sheetRes.success),
    totalItems: items.length
  };
}

function loadLocalSiteContacts() {
  try {
    if (fs.existsSync(SITE_CONTACTS_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(SITE_CONTACTS_PATH, 'utf-8'));
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {
    // ignore
  }
  return [];
}

function saveSiteContact({ siteName, engineerName, phone, location, status }) {
  const cleanSite = String(siteName || '').trim();
  if (!cleanSite) return { success: false, error: 'siteName is required' };

  const dataDir = path.dirname(SITE_CONTACTS_PATH);
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

  const list = loadLocalSiteContacts();
  const key = cleanSite.toLowerCase();
  const idx = list.findIndex(s => String(s.siteName || '').trim().toLowerCase() === key);
  const existing = idx !== -1 ? list[idx] : {};

  const updated = {
    siteName: cleanSite,
    engineerName: String(engineerName || existing.engineerName || '').trim(),
    phone: String(phone || existing.phone || '').trim(),
    location: String(location || existing.location || cleanSite).trim(),
    status: String(status || existing.status || 'On Going').trim()
  };

  if (idx !== -1) list[idx] = updated;
  else list.push(updated);

  fs.writeFileSync(SITE_CONTACTS_PATH, JSON.stringify(list, null, 2), 'utf-8');
  return { success: true, site: updated, sites: list };
}

async function getActiveSitesAndContractors() {
  const siteMap = new Map();
  const upsert = (entry) => {
    const sName = String(entry.siteName || '').trim();
    if (!sName) return;
    const key = sName.toLowerCase();
    const cur = siteMap.get(key) || {
      siteName: sName,
      engineerName: '',
      phone: '',
      location: sName,
      status: 'On Going'
    };
    if (entry.engineerName && entry.engineerName !== '-') cur.engineerName = String(entry.engineerName).trim();
    if (entry.phone && entry.phone !== '-') cur.phone = String(entry.phone).trim();
    if (entry.location && entry.location !== '-') cur.location = String(entry.location).trim();
    if (entry.status && entry.status !== '-') cur.status = String(entry.status).trim();
    siteMap.set(key, cur);
  };

  // 1. Seed from local saved site contacts
  loadLocalSiteContacts().forEach(upsert);

  if (googleDriveService.isConfigured()) {
    try {
      const token = await googleDriveService.getAccessToken();

      // 2. Read 'Sites ' tab dynamically by header row (Area | Contractor / Engineer Name | Mobile number | Gmap location | Status)
      try {
        const sitesTabRes = JSON.parse(await googleDriveService._makeHttpRequest(
          `https://sheets.googleapis.com/v4/spreadsheets/${ARASAN_SHEET_ID}/values/${encodeURIComponent("'Sites '!A1:F")}`,
          { headers: { Authorization: `Bearer ${token}` } }
        ));
        const allRows = sitesTabRes.values || [];
        if (allRows.length > 1) {
          const hdrs = allRows[0].map(h => String(h || '').trim().toLowerCase());
          const areaIdx = hdrs.findIndex(h => h.includes('area') || h.includes('site'));
          const engIdx = hdrs.findIndex(h => h.includes('contractor') || h.includes('engineer'));
          const phoneIdx = hdrs.findIndex(h => h.includes('mobile') || h.includes('phone'));
          const locIdx = hdrs.findIndex(h => h.includes('gmap') || h.includes('location'));
          const statusIdx = hdrs.findIndex(h => h.includes('status'));

          allRows.slice(1).forEach(r => {
            const areaVal = r[areaIdx !== -1 ? areaIdx : 0];
            if (!areaVal) return;
            upsert({
              siteName: areaVal,
              engineerName: engIdx !== -1 ? (r[engIdx] || '') : (r[1] || ''),
              phone: phoneIdx !== -1 ? (r[phoneIdx] || '') : '',
              location: locIdx !== -1 ? (r[locIdx] || areaVal) : areaVal,
              status: statusIdx !== -1 ? (r[statusIdx] || 'On Going') : 'On Going'
            });
          });
        }
      } catch (e) {
        console.warn('[ArasanMaterials] Sites tab read warning:', e.message);
      }

      // 3. Read Sites_Master_Profit
      try {
        const profitRes = await googleDriveService.getSiteProfitReport('all');
        if (profitRes && profitRes.success && Array.isArray(profitRes.sites)) {
          profitRes.sites.forEach(s => {
            upsert({
              siteName: s.siteName,
              engineerName: s.engineerName,
              status: s.status || 'On Going'
            });
          });
        }
      } catch (e) {
        // ignore
      }

      // 4. Read Google Drive site folders under Arasan electrical & plumbing
      try {
        const q = `'1kFr-vNqFYDBbraiu11YD1Marn2siMcFo' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`;
        const driveRes = JSON.parse(await googleDriveService._makeHttpRequest(
          `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)`,
          { headers: { Authorization: `Bearer ${token}` } }
        ));
        (driveRes.files || []).forEach(f => {
          upsert({ siteName: f.name, status: 'On Going' });
        });
      } catch (e) {
        // ignore
      }
    } catch (err) {
      console.warn('[ArasanMaterials] Failed fetching active sites:', err.message);
    }
  }

  // Filter active/ongoing sites (keep unless explicitly Closed/Completed)
  const sites = Array.from(siteMap.values()).filter(s => {
    const st = (s.status || '').toLowerCase();
    return !st.includes('closed') && !st.includes('completed') && !st.includes('inactive');
  });

  // Build unique contractors/engineers list
  const contractorMap = new Map();
  sites.forEach(s => {
    if (!s.engineerName) return;
    const key = s.engineerName.toLowerCase();
    const cur = contractorMap.get(key) || { name: s.engineerName, phone: s.phone || '', sites: [] };
    if (!cur.phone && s.phone) cur.phone = s.phone;
    if (!cur.sites.includes(s.siteName)) cur.sites.push(s.siteName);
    contractorMap.set(key, cur);
  });

  return {
    sites,
    contractors: Array.from(contractorMap.values())
  };
}

function loadHistoryFile() {
  try {
    if (fs.existsSync(HISTORY_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(HISTORY_PATH, 'utf-8'));
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {
    // ignore
  }
  return [];
}

function saveQuotationRecord(payload) {
  const dataDir = path.dirname(HISTORY_PATH);
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

  const list = loadHistoryFile();
  const id = String(payload.id || `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  const items = Array.isArray(payload.items) ? payload.items.filter(i => Number(i.qty) > 0) : [];

  const record = {
    id,
    status: payload.status === 'sent' ? 'sent' : 'draft',
    billNumber: String(payload.billNumber || 'Bill #1').trim(),
    quotationType: String(payload.quotationType || 'Electrical').trim(),
    siteName: String(payload.siteName || 'General Site').trim(),
    stageId: String(payload.stageId || '').trim(),
    stageNameEn: String(payload.stageNameEn || '').trim(),
    stageNameTa: String(payload.stageNameTa || '').trim(),
    customerName: String(payload.customerName || '').trim(),
    customerPhone: String(payload.customerPhone || '').trim(),
    dateStr: String(payload.dateStr || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })).trim(),
    notes: String(payload.notes || '').trim(),
    language: payload.language === 'en' ? 'en' : 'bilingual',
    items,
    driveUrl: String(payload.driveUrl || '').trim(),
    pdfFileName: String(payload.pdfFileName || '').trim(),
    whatsappStatus: String(payload.whatsappStatus || '').trim(),
    updatedAt: new Date().toISOString()
  };

  const idx = list.findIndex(r => r.id === id);
  if (idx !== -1) {
    list[idx] = record;
  } else {
    list.unshift(record);
  }

  const trimmed = list.slice(0, 100);
  fs.writeFileSync(HISTORY_PATH, JSON.stringify(trimmed, null, 2), 'utf-8');
  return { success: true, record, records: trimmed };
}

async function listQuotationHistory({ status, siteName } = {}) {
  const byId = new Map();
  // 1. Local disk history
  loadHistoryFile().forEach(r => {
    if (r && r.id) byId.set(r.id, r);
  });

  // 2. Permanent Google Sheet history (survives Render restarts)
  if (googleDriveService.isConfigured()) {
    try {
      const token = await googleDriveService.getAccessToken();
      const res = JSON.parse(await googleDriveService._makeHttpRequest(
        `https://sheets.googleapis.com/v4/spreadsheets/${ARASAN_SHEET_ID}/values/Material_Quotations_Log!A2:N`,
        { headers: { Authorization: `Bearer ${token}` } }
      ));
      const rows = res.values || [];
      for (let i = rows.length - 1; i >= 0; i--) {
        const r = rows[i];
        const jsonStr = r[13];
        if (jsonStr && jsonStr.startsWith('{')) {
          try {
            const parsed = JSON.parse(jsonStr);
            if (parsed && parsed.id && !byId.has(parsed.id)) {
              byId.set(parsed.id, parsed);
            }
          } catch (e) {}
        }
      }
    } catch (e) {
      // Tab might not exist yet
    }
  }

  let list = Array.from(byId.values()).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  if (status) {
    list = list.filter(r => r.status === status);
  }
  if (siteName) {
    const q = siteName.trim().toLowerCase();
    list = list.filter(r => (r.siteName || '').toLowerCase() === q || (r.siteName || '').toLowerCase().includes(q));
  }
  return list.slice(0, 100);
}

function deleteQuotationRecord(id) {
  if (!id) return { success: false, error: 'id is required' };
  const list = loadHistoryFile();
  const next = list.filter(r => r.id !== id);
  if (next.length === list.length) {
    return { success: false, error: 'Record not found' };
  }
  fs.writeFileSync(HISTORY_PATH, JSON.stringify(next, null, 2), 'utf-8');
  return { success: true, records: next };
}

async function saveDraftAndSyncSheet(payload) {
  const res = saveQuotationRecord({ ...payload, status: 'draft' });
  if (res.success && res.record) {
    await logMaterialQuotationToSheet({
      dateStr: res.record.dateStr,
      siteName: res.record.siteName,
      stageNameEn: `[${res.record.quotationType} | ${res.record.billNumber}] ${res.record.stageNameEn}`,
      customerName: res.record.customerName,
      customerPhone: res.record.customerPhone,
      language: res.record.language,
      totalItems: (res.record.items || []).length,
      driveUrl: '-',
      whatsappStatus: 'draft',
      notes: res.record.notes,
      recordId: res.record.id,
      status: 'draft',
      payloadJson: JSON.stringify(res.record)
    });
  }
  return res;
}

module.exports = {
  DEFAULT_STAGES,
  getTemplates,
  saveStageItems,
  createStage,
  updateStage,
  deleteStage,
  getActiveSitesAndContractors,
  saveSiteContact,
  saveQuotationRecord,
  saveDraftAndSyncSheet,
  listQuotationHistory,
  deleteQuotationRecord,
  generateMaterialPdfBuffer,
  submitMaterialQuotation
};
