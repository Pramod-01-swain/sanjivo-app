(function () {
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
      activeMemberId: "",
      actingAs: "",
      activePetId: "",
      telegramChatLabel: "",
      members: [],
      prescriptions: [],
      medicines: [],
      pets: [],
      alertLog: []
    };
  };
})();
