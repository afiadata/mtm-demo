# AfiaData MTM Case Simulator

An interactive demo of a pharmacist-led medication therapy management (MTM) review for type 2 diabetes, hypertension and cardiovascular disease.

Users load a fictional patient or enter their own values. The simulator then:

- **calculates key parameters**: eGFR (CKD-EPI 2021), creatinine clearance (Cockcroft–Gault), albuminuria stage, BMI, CHA₂DS₂-VA and an individualised HbA1c target;
- **checks parameter completeness**, flagging the measurements each condition needs that haven't been recorded;
- **identifies drug-related problems** classified with PCNE V9.1, each with a severity rating, a recommendation and the guideline it is based on (Kenyan MOH, ADA, KDIGO, ISH, ESC).

To make it interpretive, every flag has a **“Why this flag?”** breakdown: which parameter triggered it, the threshold, and what would change it. **What-if sliders** show problems appearing and clearing as values change. **Apply** a recommendation to see a before → after comparison and the follow-up monitoring it creates. **Guided review** walks through the case one problem at a time and asks the user to decide before revealing the answer.

The point it demonstrates is that each disease needs a different set of measurements, and that a missing or changed parameter changes what should happen to the medicines.

`index.html` is the client-facing simulator. `mtm-engine.js` holds the clinical rules. `developer.html` is the internal parameter map and method reference.

> **Educational demonstration only.** Patients are fictional and the rules are simplified from published guidelines. Not for clinical decision-making.

© AfiaData Kenya
