/*!
 * AfiaData MTM Engine v1.1.0
 * Rules engine behind the MTM Case Simulator. Works in the browser (window.MTMEngine)
 * and in Node (require('./mtm-engine.js')), so it can sit behind an API endpoint.
 * EDUCATIONAL DEMO — simplified guideline rules, fictional cases, not clinical decision support.
 */
(function (root) {
"use strict";

/* ---------- 1. Parameter knowledge base (used by developer.html) ---------- */
const DISEASES = {
  dm: {
    label: "Type 2 diabetes",
    intro: "<b>Diabetes:</b> glucose control is only half of the review. Kidney function, albuminuria and cardiovascular comorbidity now shape drug choice as much as HbA1c does, and age plus hypoglycaemia history decide how hard to push the target.",
    params: [
      {id:"hba1c",name:"HbA1c",tier:"core",target:"<7% for most adults; <8% if older, frail, hypoglycaemia-prone or with limited life expectancy",
       why:"Reflects about 3 months of glycaemia and is the main efficacy endpoint for glucose-lowering therapy.",
       action:"Above the individualised target for 3 months despite good adherence → intensify. Well below target in an older adult on a sulfonylurea or insulin → de-intensify.",
       freq:"Every 3 months until at target, then every 6 months",
       lmic:"Point-of-care HbA1c is not available in many Kenyan primary care facilities. Anaemia, sickle cell disease and recent transfusion can make HbA1c misleading."},
      {id:"fpg",name:"Fasting plasma glucose",tier:"core",target:"4.4–7.2 mmol/L",
       why:"Shows day-to-day control and is the titration signal for basal insulin.",
       action:"Titrate basal insulin to FPG. If FPG is at target but HbA1c is high, look for post-meal hyperglycaemia.",
       freq:"Every visit; structured self-monitoring if on insulin",
       lmic:"Often the only glycaemic measure at dispensary level. Glucometer strip costs limit self-monitoring, so prioritise insulin users."},
      {id:"egfr",name:"eGFR (CKD-EPI 2021)",tier:"core",target:"≥60 mL/min/1.73 m²",
       why:"Sets eligibility and dose for metformin, SGLT2 inhibitors, sulfonylureas and DPP-4 inhibitors, and stages CKD.",
       action:"Metformin: do not start at 30–44 and cap at 1000 mg/day; stop below 30. SGLT2i: start for kidney/heart protection if ≥20. Avoid glibenclamide when eGFR is reduced. Reduce sitagliptin dose below 45.",
       freq:"At least yearly; every 3–6 months if below 60",
       lmic:"Creatinine is widely available. CKD-EPI 2021 drops the race coefficient that used to overestimate kidney function in Black patients."},
      {id:"crcl",name:"CrCl (Cockcroft–Gault)",tier:"conditional",target:"Drug-specific thresholds",
       why:"Several product labels (DOACs, many antimicrobials) dose by CrCl, not eGFR. Because CrCl uses actual body weight, it diverges from eGFR in older and low-weight patients.",
       action:"Use CrCl for drugs labelled by it. When eGFR and CrCl fall on different sides of a dosing threshold, follow the label and document why.",
       freq:"Whenever a renally dosed drug is started or kidney function changes",
       lmic:"Requires a recorded weight, which is often missing from paper records."},
      {id:"uacr",name:"Urine albumin:creatinine ratio",tier:"core",target:"<3 mg/mmol",
       why:"The earliest marker of diabetic kidney disease and an independent cardiovascular risk marker.",
       action:"≥3 mg/mmol → ACE inhibitor or ARB titrated to the maximum tolerated dose, plus an SGLT2 inhibitor.",
       freq:"Yearly",
       lmic:"Often unavailable. Dipstick protein is a crude fallback that misses moderate albuminuria."},
      {id:"bmi",name:"Weight / BMI",tier:"core",target:"BMI 18.5–24.9 kg/m²",
       why:"Guides the choice between weight-reducing, weight-neutral and weight-increasing agents, and is needed to calculate CrCl.",
       action:"Overweight or obesity favours an SGLT2i or GLP-1 RA. Sulfonylureas and insulin tend to add weight.",
       freq:"Every visit", lmic:""},
      {id:"hypo",name:"Hypoglycaemia history & age",tier:"core",target:"No level 2–3 hypoglycaemia",
       why:"The strongest predictor of future severe hypoglycaemia, and a reason to change the HbA1c target.",
       action:"Relax the HbA1c target. Replace glibenclamide with gliclazide or a DPP-4 inhibitor. Review the insulin dose.",
       freq:"Every visit",
       lmic:"Glibenclamide is still common on Kenyan formularies despite its higher hypoglycaemia risk in older adults (AGS Beers 2023)."},
      {id:"comorb",name:"ASCVD, heart failure, CKD",tier:"core",target:"—",
       why:"These comorbidities move drug choice beyond glucose lowering towards organ protection.",
       action:"Add an SGLT2i or GLP-1 RA with proven cardiovascular or kidney benefit, regardless of HbA1c.",
       freq:"At diagnosis and after any new event",
       lmic:"Generic dapagliflozin has improved access, but out-of-pocket cost still drives non-adherence."},
      {id:"k",name:"Serum potassium",tier:"conditional",target:"3.5–5.0 mmol/L",
       why:"Needed once ACE inhibitors, ARBs or MRAs are used for kidney or heart protection.",
       action:"Above 5.5 → hold or reduce the RAAS blocker or MRA and review diet and other drugs.",
       freq:"1–2 weeks after starting or titrating a RAAS blocker, then periodically", lmic:""},
      {id:"ldl",name:"LDL cholesterol",tier:"conditional",target:"<1.8 mmol/L if additional risk factors; <1.4 with ASCVD",
       why:"Diabetes on its own raises cardiovascular risk.",
       action:"Age 40–75 with diabetes → at least a moderate-intensity statin; high intensity if additional risk factors are present.",
       freq:"Baseline, 4–12 weeks after a change, then yearly", lmic:""},
      {id:"b12",name:"Vitamin B12",tier:"conditional",target:"Within reference range",
       why:"Long-term metformin lowers B12, which can mimic or worsen neuropathy.",
       action:"Check periodically on long-term metformin, especially with neuropathy; replace if low.",
       freq:"Periodically on long-term metformin", lmic:""}
    ]
  },
  htn: {
    label: "Hypertension",
    intro: "<b>Hypertension:</b> blood pressure is the outcome, but kidney function, electrolytes, ancestry, pregnancy potential and comorbidities decide which drug class is safe and effective. Adherence is the parameter most often left unmeasured.",
    params: [
      {id:"bp",name:"Office blood pressure",tier:"core",target:"<140/90 mmHg minimum (Kenya 2018); <130/80 if tolerated (ISH 2020); ESC 2024 suggests 120–129 systolic",
       why:"The primary treatment outcome.",
       action:"Uncontrolled after adherence is confirmed → intensify. If 20/10 mmHg or more above target, start or move to a two-drug combination, ideally as a single pill.",
       freq:"Every visit; monthly until controlled",
       lmic:"Validated automated devices and correct cuff sizes are not available everywhere. Record the device type."},
      {id:"hbpm",name:"Home or ambulatory BP",tier:"conditional",target:"Home <135/85 mmHg",
       why:"Separates white-coat hypertension from truly uncontrolled BP, and detects masked hypertension.",
       action:"If office BP is high but home BP is controlled, avoid intensifying and reinforce monitoring.",
       freq:"Before labelling hypertension as resistant", lmic:""},
      {id:"adh",name:"Adherence (refills / pill count)",tier:"core",target:"≥80% of days covered",
       why:"The most common cause of apparently uncontrolled or resistant hypertension.",
       action:"Address cost, side effects and regimen complexity before adding drugs. Prefer once-daily single-pill combinations.",
       freq:"Every visit",
       lmic:"Stock-outs and out-of-pocket costs are frequent causes of non-adherence, not just patient behaviour."},
      {id:"egfr",name:"eGFR (CKD-EPI 2021)",tier:"core",target:"≥60 mL/min/1.73 m²",
       why:"Needed as a baseline before RAAS blockers and diuretics, and guides the choice of diuretic.",
       action:"Recheck 1–2 weeks after starting an ACEi/ARB; a creatinine rise of up to 30% is usually acceptable. Thiazides lose effect at low eGFR, so chlorthalidone or a loop diuretic may be needed.",
       freq:"Baseline, after RAAS changes, then yearly", lmic:""},
      {id:"k",name:"Serum potassium",tier:"core",target:"3.5–5.0 mmol/L",
       why:"RAAS blockers and MRAs raise potassium; thiazide and loop diuretics lower it.",
       action:"Above 5.5 → hold or reduce the ACEi/ARB/MRA. Below 3.5 on a thiazide or loop diuretic → replace potassium or add a potassium-sparing agent.",
       freq:"Baseline and 1–2 weeks after changes", lmic:""},
      {id:"na",name:"Serum sodium",tier:"conditional",target:"135–145 mmol/L",
       why:"Detects thiazide-induced hyponatraemia, which is most common in older women.",
       action:"Below 135 on a thiazide → review the dose or switch class.",
       freq:"Baseline and after starting a thiazide", lmic:""},
      {id:"uacr",name:"Urine albumin:creatinine ratio",tier:"core",target:"<3 mg/mmol",
       why:"Detects hypertension-mediated kidney damage. Albuminuria creates a compelling indication for RAAS blockade.",
       action:"Albuminuria → an ACEi or ARB as the first-choice class.",
       freq:"At baseline, then yearly (more often with diabetes or CKD)", lmic:"Often skipped at baseline in Kenyan practice, so kidney damage is missed until creatinine rises."},
      {id:"fpg",name:"Glucose & lipids (baseline work-up)",tier:"core",target:"Screen for diabetes and dyslipidaemia",
       why:"Hypertension clusters with diabetes and dyslipidaemia, and these set global cardiovascular risk.",
       action:"Newly found diabetes or high risk changes the drug choice (ACEi/ARB) and adds a statin.",
       freq:"At diagnosis, then every 1–3 years", lmic:""},
      {id:"anc",name:"African ancestry",tier:"conditional",target:"—",
       why:"Average BP response to ACEi/ARB monotherapy is smaller, and angioedema risk with ACE inhibitors is higher.",
       action:"Start with a CCB or thiazide-like diuretic, or a combination that includes one (ISH 2020). Consider an ARB rather than an ACEi where angioedema is a concern.",
       freq:"Once",
       lmic:"This applies to nearly every patient in a Kenyan clinic, yet most of the trials behind the guidelines enrolled few Africans."},
      {id:"hr",name:"Heart rate",tier:"conditional",target:"Resting 50–100 bpm",
       why:"Beta-blockers and non-dihydropyridine CCBs slow the heart rate.",
       action:"Below 50 bpm on a beta-blocker → reduce the dose or stop.",
       freq:"Every visit if on a rate-limiting drug", lmic:""},
      {id:"preg",name:"Pregnancy potential",tier:"core",target:"—",
       why:"ACE inhibitors and ARBs are teratogenic.",
       action:"Woman of childbearing potential on an ACEi/ARB → counsel on contraception, or switch to nifedipine, labetalol or methyldopa if she is planning pregnancy.",
       freq:"Every prescription", lmic:""},
      {id:"gout",name:"Uric acid / gout",tier:"conditional",target:"—",
       why:"Thiazides raise uric acid and can trigger gout.",
       action:"With gout, prefer a CCB or losartan (mildly uricosuric) over a thiazide.",
       freq:"If symptomatic", lmic:""},
      {id:"comorbH",name:"HF, post-MI, asthma, diabetes",tier:"conditional",target:"—",
       why:"Compelling indications and contraindications change the first-line drug class.",
       action:"HFrEF or post-MI → an evidence-based beta-blocker. Asthma → avoid non-selective beta-blockers. Diabetes with albuminuria → ACEi/ARB.",
       freq:"At diagnosis", lmic:""}
    ]
  },
  cvd: {
    label: "Cardiovascular disease",
    intro: "<b>Cardiovascular disease:</b> the review is driven by risk category. The same LDL value means something different in primary versus secondary prevention, heart failure therapy depends on ejection fraction, and anticoagulant doses depend on CrCl, weight and age.",
    params: [
      {id:"ldl",name:"LDL cholesterol",tier:"core",target:"<1.4 mmol/L and ≥50% reduction with established ASCVD (ESC/EAS 2019); <1.8 at high risk",
       why:"A causal driver of atherosclerosis and the titration target for lipid-lowering therapy.",
       action:"Established ASCVD → high-intensity statin. Above target on the maximum tolerated statin → add ezetimibe.",
       freq:"4–12 weeks after starting or changing therapy, then yearly", lmic:""},
      {id:"risk",name:"10-year CVD risk (WHO 2019 charts)",tier:"core",target:"—",
       why:"Decides whether primary prevention drugs are warranted.",
       action:"Use the WHO chart for Eastern sub-Saharan Africa: the laboratory version, or the non-laboratory (BMI-based) version when lipids are unavailable.",
       freq:"Every 1–5 years",
       lmic:"The non-laboratory chart allows risk estimation without a lipid panel. SCORE2 and the US Pooled Cohort Equations are not calibrated for Kenya."},
      {id:"ascvd",name:"Established ASCVD (MI, stroke, PAD)",tier:"core",target:"—",
       why:"Places the patient in the very-high-risk group and triggers the secondary-prevention bundle.",
       action:"High-intensity statin + antiplatelet + BP control, plus a beta-blocker after MI where indicated.",
       freq:"At diagnosis and after every event", lmic:""},
      {id:"lvef",name:"Left ventricular ejection fraction",tier:"conditional",target:">50%",
       why:"Classifies heart failure. HFrEF has four drug classes that reduce mortality.",
       action:"LVEF ≤40% → ACEi/ARB/ARNI, an evidence-based beta-blocker (bisoprolol, carvedilol, metoprolol succinate), an MRA and an SGLT2i.",
       freq:"At diagnosis and after a major clinical change",
       lmic:"Echocardiography is concentrated in referral hospitals, so many patients carry a heart failure label with no recorded LVEF."},
      {id:"af",name:"AF + CHA₂DS₂-VA score",tier:"conditional",target:"—",
       why:"Estimates stroke risk in atrial fibrillation.",
       action:"Score ≥2 → oral anticoagulant recommended; score 1 → consider (ESC 2024).",
       freq:"At diagnosis and when risk factors change", lmic:""},
      {id:"crcl",name:"CrCl (Cockcroft–Gault)",tier:"conditional",target:"Drug-specific thresholds",
       why:"DOAC doses and eligibility were defined by CrCl in trials and product labels.",
       action:"Rivaroxaban: 15 mg if CrCl 15–50; avoid below 15. Apixaban: reduce to 2.5 mg twice daily only if at least 2 of: age ≥80, weight ≤60 kg, creatinine ≥133 µmol/L.",
       freq:"At DOAC start and at least yearly (more often if CrCl <60)", lmic:""},
      {id:"inr",name:"INR (on warfarin)",tier:"conditional",target:"2.0–3.0 for AF/VTE",
       why:"Warfarin has a narrow therapeutic index and many interactions.",
       action:"Below 2 → check adherence and interactions, then adjust the dose. Above 3 → reduce or hold; manage values above 4.5 per protocol.",
       freq:"Weekly at initiation; every 4–12 weeks once stable",
       lmic:"Warfarin is still the most available anticoagulant in Kenyan public facilities. Limited INR access keeps time in therapeutic range low."},
      {id:"bleed",name:"Bleeding risk (HAS-BLED)",tier:"conditional",target:"—",
       why:"Identifies modifiable bleeding risk factors.",
       action:"Correct modifiable factors (uncontrolled BP, NSAIDs, unnecessary aspirin). A high score alone is not a reason to withhold anticoagulation.",
       freq:"At anticoagulant start and periodically", lmic:""},
      {id:"alt",name:"ALT",tier:"conditional",target:"<3× upper limit of normal",
       why:"Baseline before statins; large persistent rises need review.",
       action:"Persistently above 3× ULN → reduce the dose or switch statin, and investigate the cause.",
       freq:"Baseline, then if symptomatic", lmic:""},
      {id:"smoke",name:"Smoking status",tier:"core",target:"Non-smoker",
       why:"One of the strongest modifiable risk factors.",
       action:"Brief advice at every visit; pharmacotherapy (NRT, varenicline, bupropion) where available.",
       freq:"Every visit", lmic:""},
      {id:"k",name:"Serum potassium",tier:"conditional",target:"3.5–5.0 mmol/L",
       why:"Needed with MRAs and RAAS blockers in heart failure.",
       action:"Above 5.0 → do not start an MRA; above 5.5 → reduce or hold.",
       freq:"Baseline, 1 week and 4 weeks after MRA start, then periodically", lmic:""},
      {id:"egfr",name:"eGFR (CKD-EPI 2021)",tier:"conditional",target:"≥60 mL/min/1.73 m²",
       why:"Limits MRA and SGLT2i use in heart failure, and is a cardiovascular risk enhancer in its own right.",
       action:"Avoid starting spironolactone below 30. SGLT2i can be started down to an eGFR of 20.",
       freq:"With every RAAS/MRA change", lmic:""}
    ]
  }
};

/* ---------- 2. Input schema + fictional teaching cases ---------- */
const LABS = [
  {g:"Demographics", f:[{id:"age",l:"Age",u:"years"},{id:"sex",l:"Sex",type:"sex"},{id:"wt",l:"Weight",u:"kg"},{id:"ht",l:"Height",u:"cm"}]},
  {g:"Vital signs", f:[{id:"sbp",l:"Systolic BP",u:"mmHg"},{id:"dbp",l:"Diastolic BP",u:"mmHg"},{id:"hr",l:"Heart rate",u:"bpm"}]},
  {g:"Kidney & electrolytes", f:[{id:"scr",l:"Creatinine",u:"µmol/L"},{id:"k",l:"Potassium",u:"mmol/L",st:"0.1"},{id:"na",l:"Sodium",u:"mmol/L"},{id:"uacr",l:"UACR",u:"mg/mmol",st:"0.1"}]},
  {g:"Glycaemia", f:[{id:"hba1c",l:"HbA1c",u:"%",st:"0.1"},{id:"fpg",l:"Fasting glucose",u:"mmol/L",st:"0.1"}]},
  {g:"Lipids, liver & cardiac", f:[{id:"ldl",l:"LDL-C",u:"mmol/L",st:"0.1"},{id:"alt",l:"ALT",u:"U/L"},{id:"inr",l:"INR",u:"",st:"0.1"},{id:"lvef",l:"LVEF",u:"%"}]}
];
const CONDS = [
  ["dm","Type 2 diabetes"],["htn","Hypertension"],["ascvd","Coronary disease / PAD (MI, angina)"],["stroke","Prior ischaemic stroke / TIA"],
  ["hf","Heart failure"],["af","Atrial fibrillation"],["ckd","Known CKD"],["hypo","History of hypoglycaemia"],
  ["asthma","Asthma"],["gout","Gout"],["preg","Woman of childbearing potential"],["smoker","Current smoker"],["afr","African ancestry"]
];
const MEDS = [
  {g:"Glucose-lowering", m:[
    {id:"met",l:"Metformin",d:[["low","≤1000 mg/day"],["high","1500–2000 mg/day"]]},
    {id:"glib",l:"Glibenclamide"},{id:"glic",l:"Gliclazide"},{id:"ins",l:"Insulin"},
    {id:"sglt2",l:"SGLT2i (dapagliflozin / empagliflozin)"},
    {id:"sita",l:"Sitagliptin",d:[["100","100 mg"],["50","50 mg"],["25","25 mg"]]},
    {id:"glp1",l:"GLP-1 receptor agonist"}]},
  {g:"Blood pressure & heart failure", m:[
    {id:"acei",l:"Enalapril (ACEi)"},{id:"arb",l:"Losartan (ARB)"},{id:"aml",l:"Amlodipine"},{id:"nif",l:"Nifedipine"},
    {id:"thz",l:"HCTZ / chlorthalidone"},{id:"ate",l:"Atenolol"},{id:"ebb",l:"Bisoprolol / carvedilol"},{id:"prop",l:"Propranolol"},
    {id:"spiro",l:"Spironolactone"},{id:"furo",l:"Furosemide"}]},
  {g:"Lipids, antithrombotics & other", m:[
    {id:"atorva",l:"Atorvastatin",d:[["10","10 mg"],["20","20 mg"],["40","40 mg"],["80","80 mg"]]},
    {id:"simva",l:"Simvastatin",d:[["20","20 mg"],["40","40 mg"]]},
    {id:"ezet",l:"Ezetimibe 10 mg"},
    {id:"asa",l:"Aspirin"},{id:"clop",l:"Clopidogrel"},{id:"warf",l:"Warfarin"},
    {id:"riva",l:"Rivaroxaban",d:[["20","20 mg"],["15","15 mg"]]},
    {id:"apix",l:"Apixaban",d:[["5","5 mg BD"],["2.5","2.5 mg BD"]]},
    {id:"nsaid",l:"NSAID (diclofenac / ibuprofen)"}]}
];
const PLAB = {age:"Age",sex:"Sex",wt:"Weight",ht:"Height",sbp:"Systolic BP",dbp:"Diastolic BP",hr:"Heart rate",scr:"Creatinine (eGFR/CrCl)",
  k:"Potassium",na:"Sodium",uacr:"UACR",hba1c:"HbA1c",fpg:"Fasting glucose",ldl:"LDL-C",alt:"ALT",inr:"INR",lvef:"LVEF"};

const CASES = [
  {name:"Mama Wanjiru, 68", desc:"T2D + hypertension + CKD, on glibenclamide and full-dose metformin",
   s:{sex:"F", v:{age:68,wt:62,ht:158,sbp:148,dbp:86,hr:78,scr:140,k:5.2,na:138,uacr:35,hba1c:8.4,fpg:9.1,ldl:3.2,alt:25},
      c:{dm:1,htn:1,ckd:1,afr:1}, m:{met:"high",glib:true,acei:true,nsaid:true}}},
  {name:"Mr Otieno, 52", desc:"Uncontrolled hypertension on ACEi monotherapy; key labs never measured",
   s:{sex:"M", v:{age:52,wt:88,ht:172,sbp:162,dbp:98,hr:72,scr:95,k:4.1,ldl:3.6},
      c:{htn:1,smoker:1,afr:1}, m:{acei:true,nsaid:true}}},
  {name:"Mzee Kamau, 79", desc:"Post-MI with AF and HFrEF, on rivaroxaban, aspirin and atenolol",
   s:{sex:"M", v:{age:79,wt:58,ht:168,sbp:118,dbp:70,hr:64,scr:130,k:4.6,na:137,ldl:2.4,alt:30,lvef:35},
      c:{htn:1,ascvd:1,hf:1,af:1,afr:1}, m:{riva:"20",asa:true,atorva:"20",acei:true,ate:true,furo:true}}},
  {name:"Ms Achieng, 34", desc:"Young woman with hypertension and diabetes on enalapril + losartan",
   s:{sex:"F", v:{age:34,wt:79,ht:163,sbp:136,dbp:84,hr:80,scr:70,k:4.9,na:139,uacr:12,hba1c:7.6,fpg:7.8,ldl:2.9},
      c:{dm:1,htn:1,preg:1,afr:1}, m:{met:"high",acei:true,arb:true}}}
];

/* ---------- 3. Calculations & rules ---------- */
const r0 = x => Math.round(x), r1 = x => Math.round(x*10)/10;
const isNum = x => typeof x === "number" && !isNaN(x);

function derive(s){
  const v = s.v, c = s.c, d = {}, f = s.sex === "F";
  if (isNum(v.wt) && isNum(v.ht) && v.ht>0) d.bmi = v.wt / Math.pow(v.ht/100, 2);
  if (isNum(v.scr) && isNum(v.age) && v.scr>0){
    const scr = v.scr/88.4, k = f?0.7:0.9, a = f?-0.241:-0.302;
    d.egfr = 142*Math.pow(Math.min(scr/k,1),a)*Math.pow(Math.max(scr/k,1),-1.2)*Math.pow(0.9938,v.age)*(f?1.012:1);
    if (isNum(v.wt)) d.crcl = ((140-v.age)*v.wt)/(72*scr)*(f?0.85:1);
  }
  d.ckd = c.ckd || (isNum(d.egfr) && d.egfr<60) || (isNum(v.uacr) && v.uacr>=3);
  d.secPrev = c.ascvd || c.stroke;
  if (c.af){
    let sc = 0;
    if (c.hf) sc++; if (c.htn) sc++; if (c.dm) sc++; if (c.stroke) sc+=2; if (c.ascvd) sc++;
    if (isNum(v.age)){ if (v.age>=75) sc+=2; else if (v.age>=65) sc++; }
    d.cha = sc; d.chaAgeKnown = isNum(v.age);
  }
  if (c.dm) d.a1cTarget = ((isNum(v.age) && v.age>=75) || c.hypo) ? 8 : 7;
  return d;
}
function gStage(e){ return e>=90?"G1":e>=60?"G2":e>=45?"G3a":e>=30?"G3b":e>=15?"G4":"G5"; }
function aStage(u){ return u<3?"A1":u<=30?"A2":"A3"; }

const DOM = {P1:"P1 · Effectiveness", P2:"P2 · Safety"};
const CAUSE = {C1:"C1 · Drug selection", C3:"C3 · Dose selection", C7:"C7 · Patient-related"};
const DZL = {dm:"Diabetes", htn:"Hypertension", cvd:"Cardiovascular", gen:"General"};

function analyse(s, d){
  const v = s.v, c = s.c, m = s.m, out = [];
  const has = k => !!m[k];
  const F = (sev, dom, cause, dz, title, detail, action, src) => out.push({sev, dom, cause, dz, title, detail, action, src});
  const raas = has("acei")||has("arb"), ccb = has("aml")||has("nif"), thz = has("thz"),
        bb = has("ate")||has("ebb")||has("prop"), mra = has("spiro"), loop = has("furo");
  const statin = has("atorva")||has("simva");
  const hiStatin = has("atorva") && (m.atorva==="40" || m.atorva==="80");
  const oac = has("warf")||has("riva")||has("apix");
  const antiplt = has("asa")||has("clop");
  const eg = d.egfr, cr = d.crcl;

  /* ---------- DIABETES ---------- */
  if (c.dm){
    const tgt = d.a1cTarget;
    if (isNum(v.hba1c) && v.hba1c > tgt){
      const organ = (d.secPrev||c.hf||d.ckd) && !has("sglt2") && !has("glp1");
      F(v.hba1c >= tgt+1.5 ? "high":"mod","P1","C1","dm","HbA1c above individualised target",
        `HbA1c ${v.hba1c}% against an individualised target of <${tgt}%${tgt===8?" (relaxed for age or hypoglycaemia history)":""}. Check adherence and supply (C7) before changing the regimen.`,
        organ ? "Given ASCVD, heart failure or CKD, add an SGLT2 inhibitor (or GLP-1 RA). It lowers glucose and protects the heart and kidneys."
              : "Optimise metformin within the dose kidney function allows, then add a second agent chosen by comorbidity, hypoglycaemia risk, weight and cost.",
        "ADA Standards of Care; Kenya Diabetes Guidelines 2018");
    }
    const hypoDrug = has("glib")||has("glic")||has("ins");
    if (isNum(v.hba1c) && hypoDrug && v.hba1c < (tgt===8 ? 7 : 6.5) && ((isNum(v.age)&&v.age>=65) || c.hypo)){
      F("mod","P2","C3","dm","Possible over-treatment of glucose",
        `HbA1c ${v.hba1c}% is well below the individualised target in an older or hypoglycaemia-prone patient taking a sulfonylurea or insulin.`,
        "De-intensify: reduce or stop the sulfonylurea or insulin, and recheck HbA1c in 3 months.","ADA Standards of Care; AGS Beers 2023");
    }
    if (isNum(v.fpg) && v.fpg > 7.2 && has("ins")){
      F("mod","P1","C3","dm","Fasting glucose above target on insulin",
        `FPG ${v.fpg} mmol/L (target 4.4–7.2).`,
        "Titrate basal insulin with a structured fasting-glucose algorithm, unless hypoglycaemia is occurring.","ADA Standards of Care");
    }
    if (!has("sglt2") && (d.secPrev||c.hf||d.ckd) && (!isNum(eg) || eg>=20)){
      const why = [d.secPrev?"ASCVD":null, c.hf?"heart failure":null, d.ckd?"CKD":null].filter(Boolean).join(", ");
      F("high","P1","C1","dm","Untreated indication: SGLT2 inhibitor",
        `Diabetes with ${why}. SGLT2 inhibitors reduce heart failure hospitalisation and CKD progression independently of HbA1c.`,
        "Add dapagliflozin 10 mg or empagliflozin 10 mg daily (eGFR ≥20). Counsel on genital hygiene and sick-day rules. If cost is a barrier, document it and use a generic where possible.",
        "KDIGO 2022; ADA Standards of Care");
    }
    if (has("sglt2") && isNum(eg) && eg<45 && isNum(v.hba1c) && v.hba1c>tgt){
      F("info","P1","C1","dm","SGLT2i has limited glucose-lowering effect at this eGFR",
        `eGFR ${r0(eg)}. Keep the SGLT2i for organ protection, but expect little HbA1c reduction from it.`,
        "Use another agent for glycaemic control, such as a GLP-1 RA, a renally dosed DPP-4 inhibitor or insulin.","KDIGO 2022");
    }
    if (!statin && !d.secPrev && isNum(v.age) && v.age>=40 && v.age<=75){
      F("mod","P1","C1","dm","No statin in diabetes aged 40–75",
        "Diabetes at this age is an indication for at least moderate-intensity statin therapy.",
        "Start atorvastatin 10–20 mg daily, or 40–80 mg if additional risk factors (CKD, albuminuria, smoking, hypertension) are present.","ADA Standards of Care");
    }
  }
  if (has("met") && isNum(eg)){
    if (eg < 30) F("high","P2","C1","dm","Metformin contraindicated at this eGFR",
      `eGFR ${r0(eg)} mL/min/1.73 m² is below 30.`,
      "Stop metformin. Choose agents suitable for advanced CKD (GLP-1 RA, DPP-4 inhibitor at renal dose, insulin).","FDA labelling; KDIGO 2022");
    else if (eg < 45 && m.met==="high") F("high","P2","C3","dm","Metformin dose too high for kidney function",
      `eGFR ${r0(eg)} (30–44) on 1500–2000 mg/day.`,
      "Reduce to a maximum of 1000 mg/day and monitor eGFR every 3–6 months.","FDA labelling; KDIGO 2022");
  }
  if (has("glib")){
    const rs = [isNum(v.age)&&v.age>=65?"age ≥65":null, isNum(eg)&&eg<60?`eGFR ${r0(eg)}`:null, c.hypo?"prior hypoglycaemia":null].filter(Boolean);
    if (rs.length) F("high","P2","C1","dm","Glibenclamide in a patient at high hypoglycaemia risk",
      `Risk factors: ${rs.join(", ")}. Glibenclamide is long-acting with active renally cleared metabolites.`,
      "Switch to gliclazide or a DPP-4 inhibitor and counsel on recognising and treating hypoglycaemia.","AGS Beers 2023; KDIGO 2022");
  }
  if (has("sita") && isNum(eg)){
    const need = eg>=45 ? 100 : eg>=30 ? 50 : 25, cur = parseInt(m.sita,10);
    if (cur > need) F("high","P2","C3","dm","Sitagliptin dose too high for kidney function",
      `eGFR ${r0(eg)} → recommended ${need} mg daily; currently ${cur} mg.`, `Reduce to ${need} mg daily.`,"Product label (renal dosing)");
  }

  /* ---------- ALBUMINURIA ---------- */
  if (isNum(v.uacr) && v.uacr>=3 && !raas && (c.dm||c.htn||d.ckd)){
    F("high","P1","C1", c.dm?"dm":"htn","Albuminuria without ACE inhibitor or ARB",
      `UACR ${v.uacr} mg/mmol (${aStage(v.uacr)}). RAAS blockade slows kidney disease progression.`,
      `Start enalapril or losartan and titrate to the maximum tolerated dose. Recheck potassium and creatinine after 1–2 weeks.${c.preg?" Contraception counselling is essential before starting.":""}`,
      "KDIGO 2022; ISH 2020");
  }

  /* ---------- HYPERTENSION ---------- */
  const nCls = [raas,ccb,thz,bb,mra].filter(Boolean).length;
  if (c.htn && isNum(v.sbp) && isNum(v.dbp)){
    if (v.sbp>=140 || v.dbp>=90){
      let act;
      if (nCls===0) act = c.afr ? "Start treatment. With African ancestry, start with amlodipine or a thiazide-like diuretic. If BP is 20/10 mmHg or more above target, start a two-drug single-pill combination."
                                : "Start treatment. If BP is 20/10 mmHg or more above target, start a two-drug single-pill combination.";
      else if (nCls===1) act = (c.afr && raas && !ccb && !thz) ? "ACEi/ARB monotherapy is less effective with African ancestry. Add amlodipine or a thiazide-like diuretic, ideally as a single-pill combination."
                                : "Add a second class (ACEi/ARB + CCB, or + thiazide-like diuretic), ideally as a single-pill combination.";
      else if (nCls===2) act = "Move to triple therapy: ACEi/ARB + CCB + thiazide-like diuretic.";
      else act = "Apparent resistant hypertension. Confirm adherence and home BP, stop interfering drugs such as NSAIDs, then consider spironolactone if K <4.5 mmol/L and eGFR ≥45.";
      F((v.sbp>=160||v.dbp>=100)?"high":"mod","P1","C1","htn","Blood pressure uncontrolled",
        `${v.sbp}/${v.dbp} mmHg on ${nCls} antihypertensive class${nCls===1?"":"es"}. Confirm adherence, supply and measurement technique (C7) before intensifying.`,
        act,"Kenya CVD Guidelines 2018; ISH 2020; ESC 2024");
    } else if (v.sbp>=130 || v.dbp>=80){
      F("info","P1","C1","htn","Below the Kenyan threshold but above the optimal target",
        `${v.sbp}/${v.dbp} mmHg is under 140/90 but above 130/80.`,
        "If tolerated and the patient is not frail, aim for <130/80 mmHg (ESC 2024 suggests 120–129 systolic).","ISH 2020; ESC 2024");
    }
    if (v.sbp<110 && nCls>=2 && isNum(v.age) && v.age>=65){
      F("mod","P2","C3","htn","Possible over-treatment of blood pressure",
        `SBP ${v.sbp} mmHg on ${nCls} classes in an older adult.`,
        "Ask about dizziness and falls, check orthostatic BP, and consider reducing one agent.","ESC 2024");
    }
  }
  if (has("acei") && has("arb")) F("high","P2","C1","htn","Dual RAAS blockade (ACEi + ARB)",
    "Combining an ACE inhibitor with an ARB raises the risk of hyperkalaemia and acute kidney injury without cardiovascular benefit.",
    "Stop one of them. Add a CCB or thiazide-like diuretic instead if more BP lowering is needed.","ESC 2024; ISH 2020");
  if (raas && c.preg) F("high","P2","C1","htn","ACEi/ARB in a woman of childbearing potential",
    "ACE inhibitors and ARBs are teratogenic, particularly in the second and third trimesters.",
    "Confirm reliable contraception and document counselling. If pregnancy is planned or possible, switch to nifedipine, labetalol or methyldopa.","Kenya CVD Guidelines 2018; ESC 2024");
  if (isNum(v.k)){
    if (v.k>5.5 && (raas||mra)) F("high","P2","C3","htn","Hyperkalaemia on a potassium-raising drug",
      `K ${v.k} mmol/L.`, "Hold or reduce the ACEi/ARB/MRA, review diet and other drugs, and repeat potassium within days.","KDIGO; ESC HF 2021");
    else if (v.k>5.0 && mra && raas) F("mod","P2","C3","cvd","Rising potassium on MRA + RAAS blocker",
      `K ${v.k} mmol/L on spironolactone with an ACEi/ARB.`, "Reduce the spironolactone dose or frequency and recheck within 1 week.","ESC HF 2021");
    if (v.k<3.5 && (thz||loop)) F("mod","P2","C3","htn","Hypokalaemia on a diuretic",
      `K ${v.k} mmol/L.`, "Replace potassium, or add a potassium-sparing agent or ACEi/ARB if indicated.","ESC 2024");
  }
  if (isNum(v.na) && v.na<135 && thz) F("mod","P2","C1","htn","Hyponatraemia on a thiazide",
    `Na ${v.na} mmol/L.`, "Review the thiazide; switch to a CCB or ACEi/ARB if sodium keeps falling.","ESC 2024");
  if (thz && c.gout) F("mod","P2","C1","htn","Thiazide in a patient with gout",
    "Thiazides raise uric acid and can precipitate attacks.", "Prefer a CCB or losartan (mildly uricosuric).","ISH 2020");
  if (has("nsaid") && (c.htn||d.ckd||c.hf)){
    const triple = raas && (thz||loop);
    F(triple?"high":"mod","P2","C1","gen", triple ? "\u201CTriple whammy\u201D: NSAID + RAAS blocker + diuretic" : "NSAID in hypertension, CKD or heart failure",
      triple ? "This combination substantially raises the risk of acute kidney injury." : "NSAIDs raise blood pressure, worsen kidney function and cause fluid retention.",
      "Stop the NSAID. Use paracetamol or a topical NSAID, and review the indication for pain.","KDIGO; ESC 2024");
  }
  if (has("ate") && c.htn && !c.hf && !d.secPrev && !c.af) F("info","P1","C1","htn","Atenolol is not a preferred first-line antihypertensive",
    "In uncomplicated hypertension, atenolol gives less stroke protection than other classes.",
    "Prefer ACEi/ARB, CCB or a thiazide-like diuretic unless there is a compelling indication for a beta-blocker.","ESC 2024; ISH 2020");
  if (has("prop") && c.asthma) F("high","P2","C1","htn","Non-selective beta-blocker in asthma",
    "Propranolol can cause bronchospasm.", "Stop it. If a beta-blocker is required, use a cardioselective agent with caution.","ISH 2020");
  else if ((has("ate")||has("ebb")) && c.asthma) F("info","P2","C1","htn","Beta-blocker in asthma",
    "Cardioselective beta-blockers are usually tolerated, but monitor for bronchospasm.", "Use the lowest effective dose and document the indication.","ISH 2020");
  if (isNum(v.hr) && v.hr<50 && bb) F("mod","P2","C3","htn","Bradycardia on a beta-blocker",
    `HR ${v.hr} bpm.`, "Reduce the dose or stop, and check for other rate-limiting drugs.","ESC 2024");
  if (has("nif") && c.hf && isNum(v.lvef) && v.lvef<=40) F("mod","P2","C1","cvd","Nifedipine in HFrEF",
    "Nifedipine can worsen heart failure with reduced ejection fraction.", "Switch to amlodipine if a CCB is still needed for BP.","ESC HF 2021");

  /* ---------- CARDIOVASCULAR ---------- */
  if (d.secPrev){
    if (!statin) F("high","P1","C1","cvd","No statin despite established ASCVD",
      "Secondary prevention requires high-intensity statin therapy.", "Start atorvastatin 40–80 mg daily.","ESC/EAS 2019; Kenya CVD Guidelines 2018");
    else if (!hiStatin) F("mod","P1","C3","cvd","Statin intensity below recommendation",
      `Currently ${has("atorva")?"atorvastatin "+m.atorva+" mg":"simvastatin "+m.simva+" mg"} (moderate intensity).`,
      "Increase to atorvastatin 40–80 mg daily if tolerated.","ESC/EAS 2019");
    if (isNum(v.ldl) && statin){
      if (v.ldl>=1.8) F("mod","P1","C3","cvd","LDL-C above target",
        `LDL ${v.ldl} mmol/L (target <1.4, or <1.8 at minimum).`,
        !hiStatin ? "Intensify the statin first, then add ezetimibe if LDL remains above target."
          : has("ezet") ? "Already on high-intensity statin + ezetimibe: confirm adherence, recheck LDL in 4–12 weeks, and refer for specialist review if it stays high."
          : "Add ezetimibe 10 mg daily.","ESC/EAS 2019");
      else if (v.ldl>=1.4 && !has("ezet")) F("info","P1","C3","cvd","LDL-C above the ESC very-high-risk goal",
        `LDL ${v.ldl} mmol/L (ESC goal <1.4).`, "Consider adding ezetimibe if it is available and affordable.","ESC/EAS 2019");
    }
    if (!antiplt && !oac) F("high","P1","C1","cvd","No antiplatelet in secondary prevention",
      "Established ASCVD without an antiplatelet or anticoagulant.", "Start aspirin 75 mg daily (clopidogrel 75 mg if aspirin is not tolerated).","ESC; Kenya CVD Guidelines 2018");
  } else {
    if (isNum(v.ldl) && v.ldl>=4.9 && !statin) F("mod","P1","C1","cvd","Very high LDL-C without a statin",
      `LDL ${v.ldl} mmol/L: treat regardless of calculated risk and consider familial hypercholesterolaemia.`,
      "Start a high-intensity statin.","ESC/EAS 2019");
    if (has("asa") && isNum(v.age) && v.age>=70) F("mod","P2","C1","cvd","Aspirin for primary prevention in an older adult",
      "Without established ASCVD, the bleeding risk from aspirin generally outweighs the benefit at this age.",
      "Consider deprescribing aspirin.","ESC 2021 prevention; ADA");
  }
  if (antiplt && oac) F("mod","P2","C1","cvd","Antiplatelet combined with anticoagulant",
    "Combined therapy roughly doubles bleeding risk.",
    "Unless within 12 months of ACS/PCI or another specific indication, stop the antiplatelet. An anticoagulant alone is recommended for stable coronary disease with AF.","ESC 2024 AF");
  if (c.af && isNum(d.cha)){
    if (!oac && d.cha>=2) F("high","P1","C1","cvd","AF without anticoagulation",
      `CHA₂DS₂-VA = ${d.cha}${d.chaAgeKnown?"":" (age missing — score may be higher)"}.`,
      "Start an oral anticoagulant: a DOAC dosed by CrCl if affordable, or warfarin with INR monitoring (target 2–3).","ESC 2024 AF");
    else if (!oac && d.cha===1) F("info","P1","C1","cvd","AF with CHA₂DS₂-VA of 1",
      "Anticoagulation should be considered.", "Discuss benefits and bleeding risk with the patient and decide together.","ESC 2024 AF");
  }
  if (has("riva") && isNum(cr)){
    if (cr<15) F("high","P2","C1","cvd","Rivaroxaban not recommended at this CrCl",`CrCl ${r0(cr)} mL/min.`,"Stop and choose an alternative (e.g. warfarin), with specialist input.","Product label");
    else if (cr<=50 && m.riva==="20") F("high","P2","C3","cvd","Rivaroxaban dose too high for CrCl",
      `CrCl ${r0(cr)} mL/min (15–50) on 20 mg.`, "Reduce to 15 mg once daily with the evening meal.","Product label; ESC 2024 AF");
    else if (cr>50 && m.riva==="15") F("mod","P1","C3","cvd","Rivaroxaban may be under-dosed",
      `CrCl ${r0(cr)} mL/min on 15 mg.`, "Use 20 mg daily with food unless there is another documented reason for the lower dose.","Product label");
  }
  if (has("apix")){
    const crit = [isNum(v.age)&&v.age>=80?"age ≥80":null, isNum(v.wt)&&v.wt<=60?"weight ≤60 kg":null, isNum(v.scr)&&v.scr>=133?"creatinine ≥133 µmol/L":null].filter(Boolean);
    if (m.apix==="5" && crit.length>=2) F("high","P2","C3","cvd","Apixaban dose too high",
      `Meets ${crit.length} dose-reduction criteria (${crit.join(", ")}).`, "Reduce to 2.5 mg twice daily.","Product label; ESC 2024 AF");
    if (m.apix==="2.5" && crit.length<2 && (!isNum(cr)||cr>=15) && isNum(v.age) && isNum(v.wt) && isNum(v.scr))
      F("mod","P1","C3","cvd","Apixaban may be under-dosed",
        `Only ${crit.length} dose-reduction criterion met${crit.length?": "+crit.join(", "):""}. Off-label low doses raise stroke risk.`, "Use 5 mg twice daily.","Product label; ESC 2024 AF");
  }
  if (has("warf") && isNum(v.inr)){
    if (v.inr<2) F("mod","P1","C3","cvd","INR below range",`INR ${v.inr} (target 2.0–3.0).`,"Check adherence, interacting drugs and diet, then adjust the weekly dose.","Kenya CVD Guidelines 2018");
    else if (v.inr>3) F(v.inr>4.5?"high":"mod","P2","C3","cvd","INR above range",`INR ${v.inr} (target 2.0–3.0).`,
      v.inr>4.5 ? "Hold warfarin, check for bleeding and manage per protocol." : "Reduce the dose and look for new interacting drugs or acute illness.","Kenya CVD Guidelines 2018");
  }
  if (c.hf && isNum(v.lvef) && v.lvef<=40){
    const gaps = [];
    if (!raas) gaps.push("ACEi/ARB (or ARNI)");
    if (!has("ebb")) gaps.push(has("ate")||has("prop") ? "an evidence-based beta-blocker (atenolol/propranolol are not evidence-based in HFrEF)" : "an evidence-based beta-blocker");
    if (!mra) gaps.push("an MRA (spironolactone)" + ((isNum(v.k)&&v.k>5.0)||(isNum(eg)&&eg<30) ? " — check K and eGFR first" : ""));
    if (!has("sglt2")) gaps.push("an SGLT2 inhibitor");
    if (gaps.length) F("high","P1","C1","cvd","HFrEF: guideline-directed therapy incomplete",
      `LVEF ${v.lvef}%. Missing: ${gaps.join("; ")}.`,
      "Start the missing classes one at a time at low dose, monitoring BP, potassium and creatinine. Switch atenolol to bisoprolol or carvedilol.","ESC HF 2021 + 2023 update");
  }
  if (statin && isNum(v.alt) && v.alt>120) F("mod","P2","C3","cvd","ALT more than 3× upper limit on a statin",
    `ALT ${v.alt} U/L.`, "Repeat the test; if it stays raised, reduce the dose or switch statin and investigate the cause.","ESC/EAS 2019");
  if (c.smoker) F("info","P1","C7","cvd","Current smoker",
    "Smoking cessation is among the most effective cardiovascular interventions.", "Give brief advice and offer pharmacotherapy (NRT, bupropion or varenicline) where available.","WHO; Kenya CVD Guidelines 2018");

  const rank = {high:0, mod:1, info:2};
  return out.sort((a,b) => rank[a.sev]-rank[b.sev]);
}

function requiredParams(s, d){
  const c = s.c, m = s.m, has = k => !!m[k], req = [];
  const bb = has("ate")||has("ebb")||has("prop");
  if (c.dm) req.push({cond:"Type 2 diabetes", items:["hba1c","fpg","scr","uacr","wt","ldl"]});
  if (c.htn){
    // Baseline work-up: kidney damage, electrolytes and global CV risk (glucose, lipids)
    const it = ["sbp","dbp","scr","k","uacr","fpg","ldl"];
    if (has("thz")) it.push("na");
    if (bb) it.push("hr");
    req.push({cond:"Hypertension", items:it});
  }
  if (d.secPrev){
    const it = ["ldl","sbp"]; if (has("atorva")||has("simva")) it.push("alt");
    req.push({cond:"ASCVD (secondary prevention)", items:it});
  }
  if (c.hf) req.push({cond:"Heart failure", items:["lvef","k","scr","sbp","hr"]});
  if (c.af){
    const it = ["age","scr","wt"]; if (has("warf")) it.push("inr");
    req.push({cond:"Atrial fibrillation", items:it});
  }
  return req.map(r => {
    const items = [...new Set(r.items)];
    const missing = items.filter(k => !isNum(s.v[k]));
    return {...r, items, missing};
  });
}


/* ---------- 4. "Why this flag?" explanations ---------- */
// Each entry returns { t: [[parameter, patient value, rule/threshold], ...], next: "what would change this flag" }
const ALLMEDS = MEDS.reduce((a,g) => a.concat(g.m), []);
function medLabel(m, id){
  const x = ALLMEDS.find(y => y.id===id); if (!x) return id;
  if (x.d && typeof m[id]==="string"){ const o = x.d.find(z => z[0]===m[id]); return x.l + " " + (o ? o[1] : m[id]); }
  return x.l;
}
const onList = (m, ids) => { const l = ids.filter(id => m[id]).map(id => medLabel(m,id)); return l.length ? l.join(", ") : "none"; };
const val = (x, u) => isNum(x) ? (u ? `${x} ${u}` : `${x}`) : "not measured";
const valD = (x, u) => isNum(x) ? `${r0(x)} ${u}` : "not calculable";
const yn = b => b ? "yes" : "no";
const BPIDS = ["acei","arb","aml","nif","thz","ate","ebb","prop","spiro"];
function bpClassCount(m){ return [m.acei||m.arb, m.aml||m.nif, m.thz, m.ate||m.ebb||m.prop, m.spiro].filter(Boolean).length; }
function organList(c, d){ const l = [d.secPrev?"ASCVD":null, c.hf?"heart failure":null, d.ckd?"CKD":null].filter(Boolean); return l.length ? l.join(", ") : "none"; }
function chaBreakdown(c, v){
  const p = []; if (c.hf) p.push("HF +1"); if (c.htn) p.push("HTN +1");
  if (isNum(v.age)){ if (v.age>=75) p.push("age ≥75 +2"); else if (v.age>=65) p.push("age 65–74 +1"); }
  if (c.dm) p.push("diabetes +1"); if (c.stroke) p.push("stroke/TIA +2"); if (c.ascvd) p.push("vascular +1");
  return p.length ? p.join(" · ") : "no risk factors";
}
function nsaidWhy(s, d){ const c=s.c, m=s.m; return {
  t:[["NSAID","on it","Raises BP, reduces kidney perfusion, retains fluid"],
     ["Condition",[c.htn?"hypertension":null,d.ckd?"CKD":null,c.hf?"heart failure":null].filter(Boolean).join(", "),"Hypertension, CKD or heart failure"],
     ["ACEi/ARB + diuretic", yn((m.acei||m.arb)&&(m.thz||m.furo)), "All three together = \u201Ctriple whammy\u201D (high severity)"]],
  next:"Clears when the NSAID is stopped."}; }

const WHY = {
  "HbA1c above individualised target": (s,d) => ({
    t:[["HbA1c", val(s.v.hba1c,"%"), `Above individualised target <${d.a1cTarget}%`],
       ["Age / hypoglycaemia", `${val(s.v.age,"y")}${s.c.hypo?", prior hypoglycaemia":""}`, "Target is <8% if age ≥75 or prior hypoglycaemia, otherwise <7%"],
       ["ASCVD / HF / CKD", organList(s.c,d), "If present, the add-on should be organ-protective"]],
    next:`Clears when HbA1c falls below ${d.a1cTarget}% (${r1(s.v.hba1c-d.a1cTarget)} points to go).`}),
  "Possible over-treatment of glucose": (s,d) => ({
    t:[["HbA1c", val(s.v.hba1c,"%"), `Below ${d.a1cTarget===8?7:6.5}%`],
       ["Hypoglycaemia-causing drug", onList(s.m,["glib","glic","ins"]), "Sulfonylurea or insulin"],
       ["Age / hypoglycaemia", `${val(s.v.age,"y")}${s.c.hypo?", prior hypoglycaemia":""}`, "Age ≥65 or prior hypoglycaemia"]],
    next:"Clears if the sulfonylurea or insulin is reduced, or HbA1c moves back into range."}),
  "Fasting glucose above target on insulin": (s) => ({
    t:[["Fasting glucose", val(s.v.fpg,"mmol/L"), "Above 7.2 mmol/L"],["Insulin","on it","Basal insulin is titrated to FPG"]],
    next:"Clears when FPG is 4.4–7.2 mmol/L."}),
  "Untreated indication: SGLT2 inhibitor": (s,d) => ({
    t:[["Comorbidity", organList(s.c,d), "ASCVD, heart failure or CKD"],
       ["eGFR", valD(d.egfr,"mL/min/1.73 m²"), "Must be ≥20 to start"],
       ["UACR", val(s.v.uacr,"mg/mmol"), "≥3 mg/mmol counts as CKD even with normal eGFR"]],
    next: isNum(d.egfr) ? `Would no longer apply if eGFR fell below 20 (currently ${r0(d.egfr)}).` : "Measure creatinine to confirm eGFR ≥20."}),
  "SGLT2i has limited glucose-lowering effect at this eGFR": (s,d) => ({
    t:[["eGFR", valD(d.egfr,"mL/min/1.73 m²"), "Below 45: little HbA1c reduction"],["HbA1c", val(s.v.hba1c,"%"), `Above <${d.a1cTarget}%`]],
    next:"Organ protection continues down to eGFR 20; the glucose effect needs eGFR ≥45."}),
  "No statin in diabetes aged 40–75": (s) => ({
    t:[["Age", val(s.v.age,"y"), "40–75"],["Diabetes","yes","Diabetes itself is a CV risk enhancer"],["Statin","none","At least moderate intensity"]],
    next:"Clears once any statin is started."}),
  "Metformin contraindicated at this eGFR": (s,d) => ({
    t:[["eGFR", valD(d.egfr,"mL/min/1.73 m²"), "Below 30 → stop"],["Metformin", medLabel(s.m,"met"), "—"]],
    next:`Metformin is possible again above 30 (max 1000 mg/day until 45). Currently ${r0(30-d.egfr)} points below 30.`}),
  "Metformin dose too high for kidney function": (s,d) => ({
    t:[["eGFR", valD(d.egfr,"mL/min/1.73 m²"), "30–44 → max 1000 mg/day"],["Metformin", medLabel(s.m,"met"), "—"]],
    next:`Full dose is allowed at eGFR ≥45 (${r0(45-d.egfr)} points away); metformin must stop below 30 (${r0(d.egfr-30)} points away).`}),
  "Glibenclamide in a patient at high hypoglycaemia risk": (s,d) => ({
    t:[["Age", val(s.v.age,"y"), "≥65"],["eGFR", valD(d.egfr,"mL/min/1.73 m²"), "<60"],["Prior hypoglycaemia", yn(s.c.hypo), "Yes"]],
    next:"Any one of these risk factors is enough; switching agent clears the flag."}),
  "Sitagliptin dose too high for kidney function": (s,d) => ({
    t:[["eGFR", valD(d.egfr,"mL/min/1.73 m²"), "≥45: 100 mg · 30–44: 50 mg · <30: 25 mg"],["Sitagliptin", medLabel(s.m,"sita"), "—"]],
    next:"The dose steps down at eGFR 45 and again at 30."}),
  "Albuminuria without ACE inhibitor or ARB": (s) => ({
    t:[["UACR", val(s.v.uacr,"mg/mmol"), "≥3 mg/mmol"],["ACEi / ARB","none","Slows kidney disease progression"]],
    next:"Clears once an ACEi or ARB is started."}),
  "Blood pressure uncontrolled": (s) => { const n = bpClassCount(s.m); return {
    t:[["Blood pressure", `${s.v.sbp}/${s.v.dbp} mmHg`, "≥140/90 (Kenyan threshold); ≥160/100 = high severity"],
       ["Antihypertensive classes", `${n}: ${onList(s.m,BPIDS)}`, "The next step depends on how many classes are on board"],
       ["African ancestry", yn(s.c.afr), "Favours a CCB or thiazide-like diuretic early"]],
    next:`To clear, SBP must fall below 140 (${Math.max(0,s.v.sbp-139)} mmHg) and DBP below 90. The optimal target is <130/80.`}; },
  "Below the Kenyan threshold but above the optimal target": (s) => ({
    t:[["Blood pressure", `${s.v.sbp}/${s.v.dbp} mmHg`, "130–139 / 80–89 mmHg"]], next:"Clears below 130/80."}),
  "Possible over-treatment of blood pressure": (s) => ({
    t:[["Systolic BP", val(s.v.sbp,"mmHg"), "Below 110"],["Classes", `${bpClassCount(s.m)}`, "≥2"],["Age", val(s.v.age,"y"), "≥65"]],
    next:"Clears if SBP is ≥110 or one class is withdrawn."}),
  "Dual RAAS blockade (ACEi + ARB)": () => ({
    t:[["Enalapril","on it","ACE inhibitor"],["Losartan","on it","ARB"]], next:"Clears when either one is stopped."}),
  "ACEi/ARB in a woman of childbearing potential": (s) => ({
    t:[["Childbearing potential","yes","—"],["RAAS blocker", onList(s.m,["acei","arb"]), "Teratogenic"]],
    next:"Clears if switched to nifedipine, labetalol or methyldopa."}),
  "Hyperkalaemia on a potassium-raising drug": (s) => ({
    t:[["Potassium", val(s.v.k,"mmol/L"), "Above 5.5"],["K-raising drugs", onList(s.m,["acei","arb","spiro"]), "ACEi / ARB / MRA"]],
    next:`Potassium must fall by ${r1(s.v.k-5.5)} mmol/L to clear.`}),
  "Rising potassium on MRA + RAAS blocker": (s) => ({
    t:[["Potassium", val(s.v.k,"mmol/L"), "5.1–5.5"],["Spironolactone + ACEi/ARB","on both","—"]],
    next:"Above 5.5 this becomes a high-severity flag."}),
  "Hypokalaemia on a diuretic": (s) => ({
    t:[["Potassium", val(s.v.k,"mmol/L"), "Below 3.5"],["Diuretic", onList(s.m,["thz","furo"]), "Thiazide or loop"]], next:"Clears at K ≥3.5."}),
  "Hyponatraemia on a thiazide": (s) => ({
    t:[["Sodium", val(s.v.na,"mmol/L"), "Below 135"],["Thiazide","on it","—"]], next:"Clears at Na ≥135 or if the thiazide is stopped."}),
  "Thiazide in a patient with gout": () => ({
    t:[["Gout","yes","—"],["Thiazide","on it","Raises uric acid"]], next:"Clears if the thiazide is replaced."}),
  "\u201CTriple whammy\u201D: NSAID + RAAS blocker + diuretic": nsaidWhy,
  "NSAID in hypertension, CKD or heart failure": nsaidWhy,
  "Atenolol is not a preferred first-line antihypertensive": () => ({
    t:[["Atenolol","on it","—"],["Compelling indication","none (no HF, ASCVD or AF)","HF, post-MI or AF would justify a beta-blocker"]],
    next:"Would not apply with heart failure, post-MI or AF."}),
  "Non-selective beta-blocker in asthma": () => ({ t:[["Propranolol","on it","Non-selective"],["Asthma","yes","—"]], next:"Clears when propranolol is stopped."}),
  "Beta-blocker in asthma": (s) => ({ t:[["Beta-blocker", onList(s.m,["ate","ebb"]), "Cardioselective"],["Asthma","yes","—"]], next:"Informational: monitor rather than stop."}),
  "Bradycardia on a beta-blocker": (s) => ({ t:[["Heart rate", val(s.v.hr,"bpm"), "Below 50"],["Beta-blocker", onList(s.m,["ate","ebb","prop"]), "—"]], next:"Clears at HR ≥50."}),
  "Nifedipine in HFrEF": (s) => ({ t:[["LVEF", val(s.v.lvef,"%"), "≤40%"],["Nifedipine","on it","—"]], next:"Clears if switched to amlodipine."}),
  "No statin despite established ASCVD": (s,d) => ({ t:[["ASCVD", [s.c.ascvd?"coronary/PAD":null, s.c.stroke?"stroke/TIA":null].filter(Boolean).join(", "), "Secondary prevention"],["Statin","none","High intensity required"]], next:"Clears once a statin is started (high intensity to avoid the next flag)."}),
  "Statin intensity below recommendation": (s) => ({ t:[["Statin", onList(s.m,["atorva","simva"]), "Atorvastatin 40–80 mg = high intensity"]], next:"Clears at atorvastatin 40 mg or more."}),
  "LDL-C above target": (s) => ({
    t:[["LDL-C", val(s.v.ldl,"mmol/L"), "≥1.8 (ESC goal <1.4)"],["Lipid therapy", onList(s.m,["atorva","simva","ezet"]), "High-intensity statin, then ezetimibe"]],
    next:`LDL must fall ${r1(s.v.ldl-1.79)} mmol/L to clear this flag, and ${r1(s.v.ldl-1.39)} to reach the ESC goal.`}),
  "LDL-C above the ESC very-high-risk goal": (s) => ({ t:[["LDL-C", val(s.v.ldl,"mmol/L"), "1.4–1.79"]], next:"Clears below 1.4 mmol/L or once ezetimibe is added."}),
  "No antiplatelet in secondary prevention": () => ({ t:[["ASCVD","yes","—"],["Antiplatelet / anticoagulant","none","One is needed"]], next:"Clears once aspirin or clopidogrel is started."}),
  "Very high LDL-C without a statin": (s) => ({ t:[["LDL-C", val(s.v.ldl,"mmol/L"), "≥4.9"],["Statin","none","—"]], next:"Clears once a statin is started."}),
  "Aspirin for primary prevention in an older adult": (s) => ({ t:[["Aspirin","on it","—"],["ASCVD","none","Primary prevention only"],["Age", val(s.v.age,"y"), "≥70"]], next:"Would not apply with established ASCVD."}),
  "Antiplatelet combined with anticoagulant": (s) => ({ t:[["Antiplatelet", onList(s.m,["asa","clop"]), "—"],["Anticoagulant", onList(s.m,["warf","riva","apix"]), "—"]], next:"Clears when the antiplatelet is stopped (unless within 12 months of ACS/PCI)."}),
  "AF without anticoagulation": (s,d) => ({ t:[["CHA₂DS₂-VA", `${d.cha} (${chaBreakdown(s.c,s.v)})`, "≥2 → anticoagulate"],["Anticoagulant","none","—"]], next:"Clears once an anticoagulant is started."}),
  "AF with CHA₂DS₂-VA of 1": (s,d) => ({ t:[["CHA₂DS₂-VA", `${d.cha} (${chaBreakdown(s.c,s.v)})`, "1 → consider"]], next:"Becomes a firm recommendation at a score of 2."}),
  "Rivaroxaban not recommended at this CrCl": (s,d) => ({ t:[["CrCl", valD(d.crcl,"mL/min"), "Below 15 → avoid"],["eGFR (for comparison)", valD(d.egfr,"mL/min/1.73 m²"), "Not used for DOAC dosing"]], next:"—"}),
  "Rivaroxaban dose too high for CrCl": (s,d) => ({
    t:[["CrCl", valD(d.crcl,"mL/min"), ">50: 20 mg · 15–50: 15 mg · <15: avoid"],["Rivaroxaban", medLabel(s.m,"riva"), "—"],["eGFR (for comparison)", valD(d.egfr,"mL/min/1.73 m²"), "Not used for DOAC dosing"]],
    next:`CrCl uses actual weight (${val(s.v.wt,"kg")}) and age, so it is lower than eGFR in older, lighter patients. 20 mg needs CrCl >50 (${r0(51-d.crcl)} mL/min away).`}),
  "Rivaroxaban may be under-dosed": (s,d) => ({ t:[["CrCl", valD(d.crcl,"mL/min"), ">50 → 20 mg"],["Rivaroxaban", medLabel(s.m,"riva"), "—"]], next:"15 mg is correct only at CrCl 15–50."}),
  "Apixaban dose too high": (s) => ({ t:[["Age", val(s.v.age,"y"), "≥80"],["Weight", val(s.v.wt,"kg"), "≤60 kg"],["Creatinine", val(s.v.scr,"µmol/L"), "≥133 µmol/L"],["Apixaban", medLabel(s.m,"apix"), "2.5 mg if ≥2 criteria met"]], next:"The dose reduction applies when at least 2 of the 3 criteria are met."}),
  "Apixaban may be under-dosed": (s) => ({ t:[["Age", val(s.v.age,"y"), "≥80"],["Weight", val(s.v.wt,"kg"), "≤60 kg"],["Creatinine", val(s.v.scr,"µmol/L"), "≥133 µmol/L"],["Apixaban", medLabel(s.m,"apix"), "5 mg unless ≥2 criteria met"]], next:"2.5 mg is justified only with 2 or more criteria."}),
  "INR below range": (s) => ({ t:[["INR", val(s.v.inr), "Target 2.0–3.0"]], next:"Clears at INR ≥2.0."}),
  "INR above range": (s) => ({ t:[["INR", val(s.v.inr), "Target 2.0–3.0; >4.5 = high severity"]], next:"Clears at INR ≤3.0."}),
  "HFrEF: guideline-directed therapy incomplete": (s) => { const m=s.m; const on=[(m.acei||m.arb)?"RAAS blocker":null, m.ebb?"evidence-based BB":null, m.spiro?"MRA":null, m.sglt2?"SGLT2i":null].filter(Boolean); return {
    t:[["LVEF", val(s.v.lvef,"%"), "≤40% = HFrEF"],["Pillars on board", `${on.length}/4${on.length?": "+on.join(", "):""}`, "ACEi/ARB · evidence-based BB · MRA · SGLT2i"],["Potassium / eGFR", `${val(s.v.k,"mmol/L")} · ${isNum(s.v.scr)?"see eGFR":"not measured"}`, "MRA needs K ≤5.0 and eGFR ≥30"]],
    next:"Clears when all four pillars are prescribed."}; },
  "ALT more than 3× upper limit on a statin": (s) => ({ t:[["ALT", val(s.v.alt,"U/L"), "Above 120 U/L (3× ULN)"]], next:"Clears below 120 U/L."}),
  "Current smoker": () => ({ t:[["Smoking","current","—"]], next:"Clears when the patient stops smoking."})
};

/* ---------- 5. Applying a recommendation (before/after) ---------- */
// Each entry returns { label, m: new medicine object, follow: [monitoring needed] } or null if there is no single drug change to apply.
const cloneM = m => Object.assign({}, m);
const del = (m, ...ids) => { ids.forEach(id => delete m[id]); return m; };
const FU = {
  raas:"Potassium and creatinine 1–2 weeks after starting or changing an ACEi/ARB",
  bp:"Blood pressure in 2–4 weeks",
  a1c:"HbA1c in 3 months",
  egfr:"eGFR every 3–6 months",
  sglt2:"eGFR and volume status in 2–4 weeks (a small early eGFR dip is expected)",
  lipid:"LDL-C 4–12 weeks after the change",
  hypo:"Hypoglycaemia diary and education",
  crcl:"CrCl at least yearly while on a DOAC (more often if <60)",
  inr:"INR weekly until stable",
  mra:"Potassium and creatinine at 1 and 4 weeks after starting spironolactone",
  bleed:"Watch for bleeding; check haemoglobin"
};
function addBpStep(m, c){
  const raas = m.acei||m.arb, ccb = m.aml||m.nif, thz = m.thz, n = bpClassCount(m);
  if (n===0) return c.afr ? ["aml","Start amlodipine"] : (c.preg ? ["aml","Start amlodipine"] : ["acei","Start enalapril"]);
  if (n>=3) return null;
  if (!ccb) return ["aml","Add amlodipine"];
  if (!raas && !c.preg) return ["acei","Add enalapril"];
  if (!thz) return ["thz","Add a thiazide-like diuretic"];
  return null;
}
const APPLY = {
  "HbA1c above individualised target": (s,d) => {
    if ((d.secPrev||s.c.hf||d.ckd) && !s.m.sglt2 && !s.m.glp1 && (!isNum(d.egfr)||d.egfr>=20)) return {label:"Add an SGLT2 inhibitor", m:Object.assign(cloneM(s.m),{sglt2:true}), follow:[FU.sglt2, FU.a1c]};
    if (s.m.met==="low" && (!isNum(d.egfr)||d.egfr>=45)) return {label:"Titrate metformin to 1500–2000 mg/day", m:Object.assign(cloneM(s.m),{met:"high"}), follow:[FU.a1c]};
    if (!s.m.met && (!isNum(d.egfr)||d.egfr>=45)) return {label:"Start metformin", m:Object.assign(cloneM(s.m),{met:"low"}), follow:[FU.a1c, FU.egfr]};
    return null;
  },
  "Possible over-treatment of glucose": (s) => (s.m.glib||s.m.glic) ? {label:"Stop the sulfonylurea", m:del(cloneM(s.m),"glib","glic"), follow:[FU.a1c]} : null,
  "Untreated indication: SGLT2 inhibitor": (s) => ({label:"Add dapagliflozin/empagliflozin 10 mg", m:Object.assign(cloneM(s.m),{sglt2:true}), follow:[FU.sglt2]}),
  "No statin in diabetes aged 40–75": (s,d) => ({label:"Start atorvastatin 20 mg", m:Object.assign(cloneM(s.m),{atorva:"20"}), follow:[FU.lipid]}),
  "Metformin contraindicated at this eGFR": (s) => ({label:"Stop metformin", m:del(cloneM(s.m),"met"), follow:[FU.a1c]}),
  "Metformin dose too high for kidney function": (s) => ({label:"Reduce metformin to ≤1000 mg/day", m:Object.assign(cloneM(s.m),{met:"low"}), follow:[FU.egfr, FU.a1c]}),
  "Glibenclamide in a patient at high hypoglycaemia risk": (s) => ({label:"Switch glibenclamide to gliclazide", m:Object.assign(del(cloneM(s.m),"glib"),{glic:true}), follow:[FU.hypo, FU.a1c]}),
  "Sitagliptin dose too high for kidney function": (s,d) => { const need = d.egfr>=45?"100":d.egfr>=30?"50":"25"; return {label:`Reduce sitagliptin to ${need} mg`, m:Object.assign(cloneM(s.m),{sita:need}), follow:[FU.egfr]}; },
  "Albuminuria without ACE inhibitor or ARB": (s) => s.c.preg ? null /* needs an individual decision on contraception first */ : ({label:"Start enalapril", m:Object.assign(cloneM(s.m),{acei:true}), follow:[FU.raas]}),
  "Blood pressure uncontrolled": (s) => { const st = addBpStep(s.m, s.c); if (!st) return null;
    const f = [FU.bp]; if (st[0]==="acei"||st[0]==="thz") f.push(FU.raas.replace("starting or changing an ACEi/ARB","the change"));
    return {label:st[1], m:Object.assign(cloneM(s.m),{[st[0]]:true}), follow:f}; },
  "Dual RAAS blockade (ACEi + ARB)": (s) => ({label:"Stop losartan (keep enalapril)", m:del(cloneM(s.m),"arb"), follow:[FU.bp, FU.raas]}),
  "ACEi/ARB in a woman of childbearing potential": (s) => ({label:"Switch ACEi/ARB to nifedipine", m:Object.assign(del(cloneM(s.m),"acei","arb"),{nif:true}), follow:[FU.bp, "Confirm contraception and pregnancy plans"]}),
  "Hyperkalaemia on a potassium-raising drug": (s) => s.m.spiro ? {label:"Stop spironolactone", m:del(cloneM(s.m),"spiro"), follow:["Repeat potassium within 3–5 days"]} : null,
  "Hyponatraemia on a thiazide": (s) => ({label:"Replace the thiazide with amlodipine", m:Object.assign(del(cloneM(s.m),"thz"), (s.m.aml||s.m.nif)?{}:{aml:true}), follow:["Repeat sodium in 1–2 weeks", FU.bp]}),
  "Thiazide in a patient with gout": (s) => ({label:"Replace the thiazide with amlodipine", m:Object.assign(del(cloneM(s.m),"thz"), (s.m.aml||s.m.nif)?{}:{aml:true}), follow:[FU.bp]}),
  "\u201CTriple whammy\u201D: NSAID + RAAS blocker + diuretic": (s) => ({label:"Stop the NSAID", m:del(cloneM(s.m),"nsaid"), follow:["Creatinine and BP in 1–2 weeks", "Paracetamol or topical NSAID for pain"]}),
  "NSAID in hypertension, CKD or heart failure": (s) => ({label:"Stop the NSAID", m:del(cloneM(s.m),"nsaid"), follow:[FU.bp, "Paracetamol or topical NSAID for pain"]}),
  "Atenolol is not a preferred first-line antihypertensive": (s) => ({label:(s.m.aml||s.m.nif)?"Replace atenolol with a thiazide-like diuretic":"Replace atenolol with amlodipine", m:Object.assign(del(cloneM(s.m),"ate"), (s.m.aml||s.m.nif)?{thz:true}:{aml:true}), follow:[FU.bp]}),
  "Non-selective beta-blocker in asthma": (s) => ({label:"Stop propranolol", m:del(cloneM(s.m),"prop"), follow:[FU.bp]}),
  "Nifedipine in HFrEF": (s) => ({label:"Switch nifedipine to amlodipine", m:Object.assign(del(cloneM(s.m),"nif"),{aml:true}), follow:[FU.bp]}),
  "No statin despite established ASCVD": (s) => ({label:"Start atorvastatin 40 mg", m:Object.assign(cloneM(s.m),{atorva:"40"}), follow:[FU.lipid]}),
  "Statin intensity below recommendation": (s) => ({label:"Increase to atorvastatin 40 mg", m:Object.assign(del(cloneM(s.m),"simva"),{atorva:"40"}), follow:[FU.lipid]}),
  "LDL-C above target": (s) => { const hi = s.m.atorva==="40"||s.m.atorva==="80";
    if (!hi) return {label:"Increase to atorvastatin 40 mg", m:Object.assign(del(cloneM(s.m),"simva"),{atorva:"40"}), follow:[FU.lipid]};
    if (!s.m.ezet) return {label:"Add ezetimibe 10 mg", m:Object.assign(cloneM(s.m),{ezet:true}), follow:[FU.lipid]};
    return null; },
  "LDL-C above the ESC very-high-risk goal": (s) => ({label:"Add ezetimibe 10 mg", m:Object.assign(cloneM(s.m),{ezet:true}), follow:[FU.lipid]}),
  "No antiplatelet in secondary prevention": (s) => ({label:"Start aspirin 75 mg", m:Object.assign(cloneM(s.m),{asa:true}), follow:[FU.bleed]}),
  "Very high LDL-C without a statin": (s) => ({label:"Start atorvastatin 40 mg", m:Object.assign(cloneM(s.m),{atorva:"40"}), follow:[FU.lipid]}),
  "Aspirin for primary prevention in an older adult": (s) => ({label:"Deprescribe aspirin", m:del(cloneM(s.m),"asa"), follow:[]}),
  "Antiplatelet combined with anticoagulant": (s) => ({label:"Stop the antiplatelet", m:del(cloneM(s.m),"asa","clop"), follow:[FU.bleed]}),
  "AF without anticoagulation": (s,d) => {
    if (isNum(d.crcl) && d.crcl>=15) { const dose = d.crcl>50 ? "20" : "15"; return {label:`Start rivaroxaban ${dose} mg`, m:Object.assign(cloneM(s.m),{riva:dose}), follow:[FU.crcl, FU.bleed]}; }
    return {label:"Start warfarin (target INR 2–3)", m:Object.assign(cloneM(s.m),{warf:true}), follow:[FU.inr, FU.bleed]}; },
  "Rivaroxaban not recommended at this CrCl": (s) => ({label:"Switch rivaroxaban to warfarin", m:Object.assign(del(cloneM(s.m),"riva"),{warf:true}), follow:[FU.inr]}),
  "Rivaroxaban dose too high for CrCl": (s) => ({label:"Reduce rivaroxaban to 15 mg", m:Object.assign(cloneM(s.m),{riva:"15"}), follow:[FU.crcl]}),
  "Rivaroxaban may be under-dosed": (s) => ({label:"Increase rivaroxaban to 20 mg", m:Object.assign(cloneM(s.m),{riva:"20"}), follow:[FU.crcl]}),
  "Apixaban dose too high": (s) => ({label:"Reduce apixaban to 2.5 mg BD", m:Object.assign(cloneM(s.m),{apix:"2.5"}), follow:[FU.crcl]}),
  "Apixaban may be under-dosed": (s) => ({label:"Increase apixaban to 5 mg BD", m:Object.assign(cloneM(s.m),{apix:"5"}), follow:[FU.crcl]}),
  "HFrEF: guideline-directed therapy incomplete": (s,d) => { const m = cloneM(s.m), added = [], f = [];
    if (!m.acei && !m.arb){ m.acei = true; added.push("enalapril"); f.push(FU.raas); }
    if (!m.ebb){ del(m,"ate","prop"); m.ebb = true; added.push("bisoprolol (replacing any atenolol/propranolol)"); f.push("Heart rate and BP at each titration step"); }
    if (!m.spiro && (!isNum(s.v.k)||s.v.k<=5.0) && (!isNum(d.egfr)||d.egfr>=30)){ m.spiro = true; added.push("spironolactone"); f.push(FU.mra); }
    if (!m.sglt2 && (!isNum(d.egfr)||d.egfr>=20)){ m.sglt2 = true; added.push("an SGLT2i"); f.push(FU.sglt2); }
    return added.length ? {label:"Add " + added.join(", ") + " (one at a time in practice)", m, follow:f} : null; }
};

function explain(x, s, d){ const f = WHY[x.title]; return f ? f(s, d) : null; }
function fixFor(x, s, d){ const f = APPLY[x.title]; return f ? f(s, d) : null; }
/** analyse + explanation + whether a one-click fix exists */
function analyseFull(s, d){
  return analyse(s, d).map(x => { const fx = fixFor(x, s, d); return Object.assign({}, x, { why: explain(x, s, d), fix: fx ? fx.label : null }); });
}
/** applyFix(patient, drpTitle) -> { label, patient: updated patient, follow: [...] } or null */
function applyFix(patient, title){
  const s = normalise(patient), d = derive(s), f = APPLY[title] ? APPLY[title](s, d) : null;
  if (!f) return null;
  return { label: f.label, follow: f.follow, patient: { sex: s.sex, v: s.v, c: s.c, m: f.m } };
}

/* ---------- 6. Public API ---------- */
function normalise(p){
  p = p || {};
  return { sex: p.sex === "M" ? "M" : "F",
           v: Object.assign({}, p.v || p.values || {}),
           c: Object.assign({}, p.c || p.conditions || {}),
           m: Object.assign({}, p.m || p.meds || {}) };
}
/** evaluate(patient) -> { derived, completeness, drps } */
function evaluate(patient){
  const s = normalise(patient), d = derive(s);
  return { derived: d, completeness: requiredParams(s, d), drps: analyseFull(s, d) };
}

const API = { version: "1.1.0", DISEASES, LABS, CONDS, MEDS, PLAB, CASES, DOM, CAUSE, DZL,
  isNum, r0, r1, gStage, aStage, derive, analyse, requiredParams, normalise, evaluate, analyseFull, applyFix, explain };
if (typeof module !== "undefined" && module.exports) module.exports = API; else root.MTMEngine = API;
})(typeof window !== "undefined" ? window : globalThis);
