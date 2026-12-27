(function () {
  const now = Date.now();
  const day = 86400000;

  function makeSvgData(bg, accent, topText, mainText, subText) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="190" viewBox="0 0 320 190">
      <rect width="320" height="190" rx="18" fill="${bg}"/>
      <rect x="14" y="14" width="292" height="162" rx="12" fill="#ffffff" stroke="${accent}" stroke-width="2"/>
      <rect x="28" y="28" width="264" height="28" rx="8" fill="${accent}" opacity="0.14"/>
      <text x="160" y="47" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="${accent}">${topText}</text>
      <text x="160" y="110" text-anchor="middle" font-family="monospace" font-size="30" font-weight="700" fill="#102a33">${mainText}</text>
      <text x="160" y="148" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#4f6b74">${subText}</text>
    </svg>`;
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  function makePetAvatar(bg, emoji) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
      <rect width="96" height="96" rx="48" fill="${bg}"/>
      <text x="48" y="61" text-anchor="middle" font-size="44">${emoji}</text>
    </svg>`;
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  window.SANJIVO_SAMPLES = {
    bpPhoto: makeSvgData("#eef5f5", "#0f4c5c", "OMRON BP MONITOR (SAMPLE)", "128 / 82 mmHg", "Pulse 72 bpm • Ready to confirm"),
    sugarPhoto: makeSvgData("#eef7f4", "#169873", "ACCU-CHEK METER (SAMPLE)", "114 mg/dL", "Fasting • Ready to confirm"),
    oximeterPhoto: makeSvgData("#eef5f5", "#0f4c5c", "FINGER OXIMETER (SAMPLE)", "98% SpO2", "Pulse 74 bpm • Ready to confirm"),
    labPhoto: makeSvgData("#fff5ee", "#f27d42", "DIAGNOSTIC LAB REPORT", "HbA1c: 6.7%", "LDL: 112 mg/dL • TSH: 3.1 mIU/L"),
    rxPhoto: makeSvgData("#eef5f5", "#0f4c5c", "DR. RAO EYE CLINIC (RX)", "Moxifloxacin Drops", "1 drop • Morning & Night • 7 days"),
    stripBp: makeSvgData("#eef5f5", "#0f4c5c", "TELMISARTAN 40 MG", "10 Tablets", "BP • Morning"),
    stripDerm: makeSvgData("#fff5ee", "#f27d42", "MOMETASONE 0.1%", "Cream Tube 15g", "Skin • Night"),
    stripVit: makeSvgData("#eef7f4", "#169873", "VITAMIN B12 1500mcg", "15 Tablets", "Supplement • Afternoon"),
    vetCard: makeSvgData("#eef7f4", "#169873", "VACCINATION CARD", "Rabies Booster", "Dr. Joshi Pet Clinic • Verified")
  };

  window.createSeedState = function () {
    return {
      familyId: "fam_01",
      lang: "en",
      seniorMode: false,
      theme: "auto",
      activeMemberId: "m_dad",
      actingAs: "Priya (Self)",
      activePetId: "pt_tommy",
      telegramChatLabel: "Family Group Bot (linked via /start)",
      members: [
        {
          id: "m_dad",
          name: "Ramesh (Dad)",
          role: "Parent • BP & Diabetes",
          phone: "9820011223",
          heightCm: 170,
          shareVitals: true,
          hideMoodNotes: false,
          goals: { water: 8, steps: 6000, bpSys: 140, bpDia: 90, fastingSugar: 126, postMealSugar: 180 },
          daily: { water: 6, steps: 5420, sleepHrs: 7.2, mood: "Calm", mealNote: "Oats idli breakfast, dal-roti lunch, low salt.", src: "csv" },
          vitals: { spo2: 97, pulse: 72, temp: 98.4, weight: 71.5, src: "device_ocr" },
          weightHistory: [
            { date: "Nov 15", val: 72.8 },
            { date: "Dec 01", val: 72.1 },
            { date: "Dec 15", val: 71.8 },
            { date: "Dec 26", val: 71.5 }
          ],
          bpLogs: [
            { id: "bp1", ts: now - 10 * day, sys: 132, dia: 85, pulse: 74, ctx: "Morning", note: "Before walk", src: "manual" },
            { id: "bp2", ts: now - 5 * day, sys: 138, dia: 88, pulse: 76, ctx: "Evening", note: "Busy day", src: "device_ocr" },
            { id: "bp3", ts: now - 2 * day, sys: 126, dia: 82, pulse: 72, ctx: "Morning", note: "After resting 5m", src: "device_ocr" },
            { id: "bp4", ts: now - 3600000, sys: 144, dia: 90, pulse: 78, ctx: "Morning", note: "Slight salt meal last night", src: "device_ocr" }
          ],
          sugarLogs: [
            { id: "sg1", ts: now - 8 * day, val: 118, ctx: "Fasting", note: "Normal morning", src: "manual" },
            { id: "sg2", ts: now - 4 * day, val: 164, ctx: "After Meal", note: "Lunch rice", src: "device_ocr" },
            { id: "sg3", ts: now - 1 * day, val: 122, ctx: "Fasting", note: "Post-walk check", src: "manual" }
          ],
          labs: [
            { id: "lb1", test: "HbA1c", value: "6.8", unit: "%", date: "2026-12-10", verified: true, photo: window.SANJIVO_SAMPLES.labPhoto },
            { id: "lb2", test: "LDL Cholesterol", value: "108", unit: "mg/dL", date: "2026-12-10", verified: true, photo: "" },
            { id: "lb3", test: "Serum Creatinine (KFT)", value: "0.9", unit: "mg/dL", date: "2026-12-10", verified: true, photo: "" }
          ],
          screenings: [
            { id: "sc1", name: "Eye / Retina Check", last: "2026-01-12", due: "2027-01-12", status: "due_soon" },
            { id: "sc2", name: "ECG / Heart Review", last: "2026-06-05", due: "2027-06-05", status: "ok" },
            { id: "sc3", name: "Dental Checkup", last: "2026-03-18", due: "2026-12-18", status: "overdue" },
            { id: "sc4", name: "Diabetic Foot Exam", last: "2026-09-20", due: "2027-03-20", status: "ok" }
          ]
        },
        {
          id: "m_mom",
          name: "Sunita (Mom)",
          role: "Parent • BP & Thyroid",
          phone: "9820011224",
          heightCm: 158,
          shareVitals: true,
          hideMoodNotes: true,
          goals: { water: 7, steps: 4500, bpSys: 135, bpDia: 88, fastingSugar: 120, postMealSugar: 165 },
          daily: { water: 5, steps: 3250, sleepHrs: 6.5, mood: "Tired", mealNote: "Personal note kept private from family cards.", src: "manual" },
          vitals: { spo2: 98, pulse: 75, temp: 98.6, weight: 61.2, src: "manual" },
          weightHistory: [
            { date: "Nov 15", val: 61.9 },
            { date: "Dec 01", val: 61.6 },
            { date: "Dec 26", val: 61.2 }
          ],
          bpLogs: [
            { id: "mbp1", ts: now - 3 * day, sys: 124, dia: 78, pulse: 74, ctx: "Morning", note: "Feeling rested", src: "manual" },
            { id: "mbp2", ts: now - 7200000, sys: 128, dia: 80, pulse: 76, ctx: "Morning", note: "Routine check", src: "device_ocr" }
          ],
          sugarLogs: [
            { id: "msg1", ts: now - 2 * day, val: 106, ctx: "Fasting", note: "Good fasting", src: "manual" }
          ],
          labs: [
            { id: "mlb1", test: "TSH (Thyroid)", value: "3.2", unit: "mIU/L", date: "2026-11-28", verified: true, photo: "" },
            { id: "mlb2", test: "Vitamin D", value: "28", unit: "ng/mL", date: "2026-11-28", verified: true, photo: "" }
          ],
          screenings: [
            { id: "msc1", name: "Eye Check", last: "2026-04-10", due: "2027-04-10", status: "ok" },
            { id: "msc2", name: "Dental Checkup", last: "2026-05-12", due: "2027-05-12", status: "ok" }
          ]
        },
        {
          id: "m_self",
          name: "Priya (Self)",
          role: "Caregiver • Wellness",
          phone: "9820011225",
          heightCm: 162,
          shareVitals: true,
          hideMoodNotes: true,
          goals: { water: 8, steps: 8000, bpSys: 135, bpDia: 85, fastingSugar: 110, postMealSugar: 150 },
          daily: { water: 7, steps: 7480, sleepHrs: 7.5, mood: "Happy", mealNote: "Personal food diary.", src: "csv" },
          vitals: { spo2: 99, pulse: 68, temp: 98.4, weight: 58.0, src: "csv" },
          weightHistory: [
            { date: "Nov 15", val: 58.6 },
            { date: "Dec 26", val: 58.0 }
          ],
          bpLogs: [
            { id: "sbp1", ts: now - day, sys: 116, dia: 76, pulse: 68, ctx: "Morning", note: "Routine", src: "manual" }
          ],
          sugarLogs: [
            { id: "ssg1", ts: now - 5 * day, val: 92, ctx: "Fasting", note: "Annual wellness", src: "manual" }
          ],
          labs: [
            { id: "slb1", test: "CBC Hemoglobin", value: "12.9", unit: "g/dL", date: "2026-10-15", verified: true, photo: "" }
          ],
          screenings: [
            { id: "ssc1", name: "Annual Dental", last: "2026-08-01", due: "2027-08-01", status: "ok" }
          ]
        }
      ],
      prescriptions: [
        { id: "rx_mehta", memberId: "m_dad", doctor: "Dr. Mehta (MD)", specialty: "BP & Sugar", date: "2026-12-01", status: "confirmed", photo: window.SANJIVO_SAMPLES.stripBp },
        { id: "rx_sharma", memberId: "m_dad", doctor: "Dr. Sharma (Derm)", specialty: "Skin / Derm", date: "2026-12-20", status: "confirmed", photo: window.SANJIVO_SAMPLES.stripDerm },
        { id: "rx_mom_thy", memberId: "m_mom", doctor: "Dr. Kulkarni (MD)", specialty: "Thyroid & BP", date: "2026-11-28", status: "confirmed", photo: "" }
      ],
      medicines: [
        { id: "med1", memberId: "m_dad", rxId: "rx_mehta", name: "Telmisartan 40 mg", form: "Tablet", slot: "Morning", time: "7:30 AM", freq: "Daily • Ongoing", note: "After breakfast", stock: 4, status: "taken", photo: window.SANJIVO_SAMPLES.stripBp, photoVerified: true },
        { id: "med2", memberId: "m_dad", rxId: "rx_mehta", name: "Metformin 500 mg", form: "Tablet", slot: "Night", time: "8:30 PM", freq: "Daily • Ongoing", note: "After dinner", stock: 18, status: "pending", photo: "", photoVerified: false },
        { id: "med3", memberId: "m_dad", rxId: "rx_sharma", name: "Mometasone 0.1% Cream", form: "Cream", slot: "Night", time: "9:30 PM", freq: "Daily • 14 days", note: "Thin layer on patch", stock: 1, status: "pending", photo: window.SANJIVO_SAMPLES.stripDerm, photoVerified: true },
        { id: "med4", memberId: "m_dad", rxId: null, name: "Vitamin B12 1500mcg", form: "Tablet", slot: "Afternoon", time: "2:00 PM", freq: "Daily • Ongoing", note: "Added manually", stock: 22, status: "missed", photo: window.SANJIVO_SAMPLES.stripVit, photoVerified: true },
        { id: "med5", memberId: "m_mom", rxId: "rx_mom_thy", name: "Thyronorm 50 mcg", form: "Tablet", slot: "Morning", time: "6:45 AM", freq: "Daily • Ongoing", note: "Empty stomach", stock: 12, status: "taken", photo: "", photoVerified: false },
        { id: "med6", memberId: "m_mom", rxId: "rx_mom_thy", name: "Amlodipine 5 mg", form: "Tablet", slot: "Morning", time: "8:30 AM", freq: "Daily • Ongoing", note: "After breakfast", stock: 5, status: "pending", photo: "", photoVerified: false }
      ],
      pets: [
        {
          id: "pt_tommy",
          name: "Tommy",
          type: "Dog",
          breed: "Indie / Labrador Mix",
          age: "4 yrs",
          vetName: "Dr. Joshi Pet Clinic",
          vetPhone: "9820011223",
          photo: makePetAvatar("#e4f3ef", "🐶"),
          tasks: [
            { id: "t1", category: "Feeding", title: "Morning Meal (Kibble + Curd)", time: "8:00 AM", done: true, doneBy: "Ramesh (Dad)", doneAt: "8:05 AM" },
            { id: "t2", category: "Water", title: "Refill Fresh Water Bowl", time: "10:00 AM", done: true, doneBy: "Priya (Self)", doneAt: "10:12 AM" },
            { id: "t3", category: "Walk", title: "Evening Park Walk (30 min)", time: "6:00 PM", done: false, doneBy: "", doneAt: "" },
            { id: "t4", category: "Medicine", title: "Tick & Flea Preventive", time: "9:00 PM", done: false, doneBy: "", doneAt: "" }
          ],
          vaccines: [
            { id: "v1", title: "Rabies Booster", due: "2027-01-02", status: "due_soon", photo: window.SANJIVO_SAMPLES.vetCard },
            { id: "v2", title: "Deworming Tablet", due: "2026-12-20", status: "overdue", photo: "" },
            { id: "v3", title: "DHPPi 9-in-1", due: "2027-06-15", status: "ok", photo: "" }
          ],
          supplies: [
            { id: "sp1", item: "Dry Dog Food", qty: 1, unit: "kg", low: 2 },
            { id: "sp2", item: "Dog Shampoo", qty: 1, unit: "bottle", low: 1 },
            { id: "sp3", item: "Dental Chew Sticks", qty: 8, unit: "pcs", low: 4 }
          ],
          grooming: [
            { id: "g1", title: "Bath & Dry", last: "2026-12-12" },
            { id: "g2", title: "Nail Trim", last: "2026-12-01" },
            { id: "g3", title: "Ear Clean", last: "2026-12-18" }
          ],
          weights: [
            { date: "Oct", val: 21.8 },
            { date: "Nov", val: 22.1 },
            { date: "Dec", val: 22.4 }
          ]
        },
        {
          id: "pt_mithu",
          name: "Mithu",
          type: "Cat",
          breed: "Domestic Shorthair",
          age: "2 yrs",
          vetName: "Dr. Joshi Pet Clinic",
          vetPhone: "9820011223",
          photo: makePetAvatar("#fff1e8", "🐱"),
          tasks: [
            { id: "mt1", category: "Feeding", title: "Morning Wet Food", time: "7:45 AM", done: true, doneBy: "Sunita (Mom)", doneAt: "7:50 AM" },
            { id: "mt2", category: "Clean", title: "Scoop Litter Box", time: "7:00 PM", done: false, doneBy: "", doneAt: "" }
          ],
          vaccines: [
            { id: "mv1", title: "Tricat Booster", due: "2027-03-10", status: "ok", photo: "" }
          ],
          supplies: [
            { id: "msp1", item: "Clumping Cat Litter", qty: 2, unit: "kg", low: 3 },
            { id: "msp2", item: "Wet Cat Pouches", qty: 10, unit: "pcs", low: 5 }
          ],
          grooming: [
            { id: "mg1", title: "Fur Brushing", last: "2026-12-24" }
          ],
          weights: [
            { date: "Oct", val: 3.7 },
            { date: "Nov", val: 3.8 },
            { date: "Dec", val: 3.9 }
          ]
        }
      ],
      alertLog: [
        { id: "a1", text: "BP 144/90 (High) logged for Ramesh (Dad) — queued for Telegram Bot.", ts: now - 3600000 }
      ]
    };
  };
})();
