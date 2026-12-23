// Fixed app data: storage keys, options, the 14 muscles and the exercise library.

export const STORAGE = {
  workouts: 'simpleWorkoutLog_v1',
  settings: 'simpleWorkoutLog_settings_v1',
  draft: 'simpleWorkoutLog_draft_v1',
  ui: 'simpleWorkoutLog_ui_v1',
  rest: 'simpleWorkoutLog_rest_v1',         // a running rest timer
  damaged: 'simpleWorkoutLog_damaged_v1',   // entries that couldn't be read, kept aside
};

export const UNITS = ['lbs', 'kg'];
// theme → browser bar color. New themes also need a block in css/themes.css
// and an option in the Theme menu (index.html).
export const THEMES = {
  default: '#0b1112', amoled: '#000000', light: '#f2f6f6',
  desktop: '#000080', aerobics: '#fff4d6', lcd: '#9bbc0f', chrome: '#1d2228',
};
export const LBS_PER_KG = 2.20462262;
export const SECONDARY_WEIGHT = 0.5;      // fractional set counting (Pelland et al., 2026)
export const SESSION_REGRESSION = 0.025;  // a 2.5% drop in best estimated 1RM counts as a dip

// [id, label, region]. The region is only used to title history days.
export const MUSCLES = [
  ['chest', 'Chest', 'Chest'],
  ['fdelt', 'Front delts', 'Shoulders'],
  ['sdelt', 'Side delts', 'Shoulders'],
  ['rdelt', 'Rear delts', 'Shoulders'],
  ['lats', 'Lats', 'Back'],
  ['uback', 'Upper back', 'Back'],
  ['biceps', 'Biceps', 'Arms'],
  ['triceps', 'Triceps', 'Arms'],
  ['forearms', 'Forearms', 'Arms'],
  ['abs', 'Abs', 'Abs'],
  ['quads', 'Quads', 'Legs'],
  ['hams', 'Hamstrings', 'Legs'],
  ['glutes', 'Glutes', 'Legs'],
  ['calves', 'Calves', 'Legs'],
];
export const MUSCLE_IDS = MUSCLES.map(([id]) => id);
const muscleInfo = new Map(MUSCLES.map(([id, label, region]) => [id, { label, region }]));
export const muscleLabel = id => muscleInfo.get(id)?.label ?? id;
export const muscleRegion = id => muscleInfo.get(id)?.region ?? '';

// Training splits: the days in the order they take turns, and the muscles each is
// for. title = how the day is called on Today; focuses = focus days that alternate.
const LEGS = ['quads', 'hams', 'glutes', 'calves'], UPPER = ['chest', 'fdelt', 'sdelt', 'rdelt', 'lats', 'uback', 'biceps', 'triceps', 'forearms'];
const PUSH = ['chest', 'fdelt', 'sdelt', 'triceps'], PULL = ['lats', 'uback', 'rdelt', 'biceps', 'forearms'];
export const PLANS = {
  full: { label: 'Full body', often: 'usually 2–3 a week', days: {
    full: { label: 'Full body', title: 'Full body', muscles: [...UPPER, ...LEGS] } } },
  ul: { label: 'Upper / lower', often: 'usually 4 a week', days: {
    upper: { label: 'Upper', title: 'Upper day', focuses: ['chest', 'back'], muscles: UPPER },
    lower: { label: 'Lower', title: 'Lower day', focuses: ['quads', 'hams'], muscles: LEGS } } },
  ppl: { label: 'Push / pull / legs', often: 'usually 3–6 a week', days: {
    push: { label: 'Push', title: 'Push day', focuses: ['chest', 'delts'], muscles: PUSH },
    pull: { label: 'Pull', title: 'Pull day', focuses: ['uback', 'lats'], muscles: PULL },
    legs: { label: 'Legs', title: 'Leg day', focuses: ['quads', 'hams'], muscles: LEGS } } },
  pplul: { label: 'Push / pull / legs / upper / lower', often: 'usually 5 a week', days: {
    push: { label: 'Push', title: 'Push day', muscles: PUSH },
    pull: { label: 'Pull', title: 'Pull day', muscles: PULL },
    legs: { label: 'Legs', title: 'Leg day', muscles: LEGS },
    upper: { label: 'Upper', title: 'Upper day', muscles: UPPER },
    lower: { label: 'Lower', title: 'Lower day', muscles: LEGS } } },
  arnold: { label: 'Arnold split', often: 'usually 3–6 a week', days: {
    chestback: { label: 'Chest + back', title: 'Chest + back', muscles: ['chest', 'lats', 'uback'] },
    shoulderarms: { label: 'Shoulders + arms', title: 'Shoulders + arms', muscles: ['fdelt', 'sdelt', 'rdelt', 'biceps', 'triceps', 'forearms'] },
    legs: { label: 'Legs', title: 'Leg day', muscles: LEGS } } },
  bro: { label: 'One muscle group a day', often: 'usually 5 a week', days: {
    chest: { label: 'Chest', title: 'Chest day', muscles: ['chest'] },
    back: { label: 'Back', title: 'Back day', muscles: ['lats', 'uback'] },
    shoulders: { label: 'Shoulders', title: 'Shoulder day', muscles: ['fdelt', 'sdelt', 'rdelt'] },
    arms: { label: 'Arms', title: 'Arm day', muscles: ['biceps', 'triceps', 'forearms'] },
    legs: { label: 'Legs', title: 'Leg day', muscles: LEGS } } },
};

// Built-in exercise library: [names (first is the display name, the rest are
// aliases), primary muscles, secondary muscles, ExRx.net page under EXRX_BASE,
// options]. Entries without a page link to an ExRx site search instead.
// Options: BW = bodyweight × reps (weight is added load), HOLD = timed hold,
// SIDE = done one side at a time (sets are logged per side).
//
// Where the muscles come from: ExRx's target muscle is a primary one, and the
// assisting muscles that do a real share of the work are secondary (ExRx also
// lists small stabilizers, which don't count as sets). Studies settle the rest:
// squats grow quads and glutes but not hamstrings (Kubo et al., 2019); step-ups,
// lunges, hip thrusts and deadlifts all work the glutes hard (Neto et al., 2020);
// rows work the mid back more than pulldowns, which favour the lats; overhead
// presses work the side delts too, bench presses barely (Campos et al., 2020).
const BW = { type: 'bodyweight' }, HOLD = { type: 'time' };
const SIDE = { side: true }, BW_SIDE = { type: 'bodyweight', side: true }, HOLD_SIDE = { type: 'time', side: true };
export const EXRX_BASE = 'https://exrx.net/WeightExercises/';
export const LIBRARY = [
  // Chest
  [['Bench Press', 'Barbell Bench Press', 'Flat Bench Press', 'Flat Bench'], ['chest'], ['fdelt', 'triceps'], 'PectoralSternal/BBBenchPress'],
  [['Incline Bench Press', 'Incline Barbell Press'], ['chest'], ['fdelt', 'triceps'], 'PectoralClavicular/BBInclineBenchPress'],
  [['Decline Bench Press'], ['chest'], ['triceps'], 'PectoralSternal/BBDeclineBenchPress'],
  [['Dumbbell Bench Press', 'DB Bench Press'], ['chest'], ['fdelt', 'triceps'], 'PectoralSternal/DBBenchPress'],
  [['Incline Dumbbell Press', 'Incline DB Press'], ['chest'], ['fdelt', 'triceps'], 'PectoralClavicular/DBInclineBenchPress'],
  [['Machine Chest Press', 'Chest Press'], ['chest'], ['fdelt', 'triceps'], 'PectoralSternal/LVChestPress'],
  [['Push-Up', 'Pushup', 'Push Up'], ['chest'], ['fdelt', 'triceps'], 'PectoralSternal/BWPushup', BW],
  [['Dips', 'Dip', 'Chest Dip'], ['chest', 'triceps'], ['fdelt'], 'PectoralSternal/BWChestDip', BW],
  [['Cable Fly', 'Cable Crossover', 'Chest Fly'], ['chest'], ['fdelt'], 'PectoralSternal/CBStandingFly'],
  [['Pec Deck', 'Machine Fly'], ['chest'], ['fdelt'], 'PectoralSternal/LVPecDeckFly'],
  [['Landmine Press'], ['fdelt'], ['chest', 'triceps'], '', SIDE],
  [['Diamond Push-Up', 'Close-Grip Push-Up'], ['triceps', 'chest'], ['fdelt'], '', BW],
  [['Decline Push-Up'], ['chest'], ['fdelt', 'triceps'], '', BW],
  [['Dumbbell Fly'], ['chest'], ['fdelt'], 'PectoralSternal/DBFly'],
  [['Incline Dumbbell Fly'], ['chest'], ['fdelt'], 'PectoralClavicular/DBInclineFly'],
  [['Incline Cable Fly', 'Low-to-High Cable Fly'], ['chest'], ['fdelt'], 'PectoralClavicular/CBInclineFly'],
  [['Cable Chest Press', 'Standing Cable Chest Press'], ['chest'], ['fdelt', 'triceps'], 'PectoralSternal/CBStandingChestPress'],
  [['Decline Dumbbell Press', 'Decline DB Press'], ['chest'], ['fdelt', 'triceps'], 'PectoralSternal/DBDeclineBenchPress'],
  [['Smith Machine Bench Press', 'Smith Bench Press'], ['chest'], ['fdelt', 'triceps'], 'PectoralSternal/SMBenchPress'],
  [['Smith Machine Incline Press', 'Smith Incline Bench Press'], ['chest'], ['fdelt', 'triceps'], 'PectoralClavicular/SMInclineBenchPress'],
  [['Incline Machine Press', 'Incline Chest Press'], ['chest'], ['fdelt', 'triceps'], 'PectoralClavicular/LVInclineChestPress'],
  [['Decline Machine Press', 'Decline Chest Press'], ['chest'], ['fdelt', 'triceps'], 'PectoralSternal/LVDeclineChestPress'],
  [['Incline Push-Up'], ['chest'], ['fdelt', 'triceps'], 'PectoralSternal/BWInclinePushup', BW],
  // Shoulders
  [['Overhead Press', 'OHP', 'Military Press', 'Standing Press', 'Barbell Overhead Press'], ['fdelt'], ['sdelt', 'triceps'], 'DeltoidAnterior/BBMilitaryPress'],
  [['Dumbbell Shoulder Press', 'Seated Dumbbell Press', 'DB Shoulder Press', 'Shoulder Press'], ['fdelt'], ['sdelt', 'triceps'], 'DeltoidAnterior/DBShoulderPress'],
  [['Arnold Press'], ['fdelt'], ['sdelt', 'triceps'], 'DeltoidAnterior/DBArnoldPress'],
  [['Lateral Raise', 'Dumbbell Lateral Raise', 'Side Raise'], ['sdelt'], [], 'DeltoidLateral/DBLateralRaise'],
  [['Front Raise'], ['fdelt'], [], 'DeltoidAnterior/DBFrontRaise'],
  [['Upright Row'], ['sdelt'], ['uback'], 'DeltoidLateral/DBUprightRow'],
  [['Rear Delt Fly', 'Reverse Fly'], ['rdelt'], ['uback'], 'DeltoidPosterior/DBRearLateralRaise'],
  [['Face Pull'], ['rdelt'], ['uback']],
  [['Pike Push-Up'], ['fdelt'], ['triceps', 'uback'], '', BW],
  [['Handstand Push-Up', 'HSPU'], ['fdelt', 'triceps'], ['uback'], '', BW],
  [['Y-Raise', 'Prone Y Raise'], ['uback'], ['sdelt', 'rdelt']],
  [['Cable Rear Delt Fly', 'Cable Reverse Fly'], ['rdelt'], ['uback']],
  [['Seated Barbell Overhead Press', 'Seated Military Press'], ['fdelt'], ['sdelt', 'triceps'], 'DeltoidAnterior/BBSeatedMilitaryPress'],
  [['Machine Shoulder Press'], ['fdelt'], ['sdelt', 'triceps'], 'DeltoidAnterior/LVShoulderPress'],
  [['Smith Machine Shoulder Press', 'Smith Shoulder Press'], ['fdelt'], ['sdelt', 'triceps'], 'DeltoidAnterior/SMShoulderPress'],
  [['Lateral Raise (Cable)', 'Cable Lateral Raise'], ['sdelt'], [], 'DeltoidLateral/CBLateralRaise'],
  [['Machine Lateral Raise'], ['sdelt'], [], 'DeltoidLateral/LVLateralRaise'],
  [['Cable Front Raise'], ['fdelt'], [], 'DeltoidAnterior/CBFrontRaise'],
  [['Cable Upright Row'], ['sdelt'], ['uback'], 'DeltoidLateral/CBUprightRow'],
  [['Reverse Pec Deck', 'Machine Rear Delt Fly'], ['rdelt'], ['uback'], 'DeltoidPosterior/LVRearLateralRaise'],
  [['Rear Delt Row', 'Dumbbell Rear Delt Row'], ['rdelt'], ['uback'], 'DeltoidPosterior/DBRearDeltRow', SIDE],
  // Back
  [['Pull-Up', 'Pullup', 'Pull Up'], ['lats'], ['biceps', 'uback'], 'LatissimusDorsi/BWPullup', BW],
  [['Chin-Up', 'Chinup', 'Chin Up'], ['lats'], ['biceps', 'uback'], 'LatissimusDorsi/BWUnderhandChinup', BW],
  [['Lat Pulldown', 'Lat Pull Down', 'Pulldown'], ['lats'], ['biceps', 'uback'], 'LatissimusDorsi/CBFrontPulldown'],
  [['Straight-Arm Pulldown', 'Straight Arm Pulldown'], ['lats'], [], 'LatissimusDorsi/CBBentoverPullover'],
  [['Barbell Row', 'Bent-Over Row', 'Bent Over Row', 'Pendlay Row'], ['uback', 'lats'], ['rdelt', 'biceps'], 'BackGeneral/BBBentOverRow'],
  [['Dumbbell Row', 'One-Arm Dumbbell Row', 'DB Row'], ['lats', 'uback'], ['rdelt', 'biceps'], 'BackGeneral/DBBentOverRow', SIDE],
  [['Seated Cable Row', 'Cable Row'], ['uback', 'lats'], ['rdelt', 'biceps'], 'BackGeneral/CBSeatedRow'],
  [['Chest-Supported Row', 'Machine Row'], ['uback', 'lats'], ['rdelt', 'biceps'], 'BackGeneral/LVTBarRow'],
  [['Shrug', 'Barbell Shrug'], ['uback'], ['forearms'], 'TrapeziusUpper/BBShrug'],
  [['Deadlift', 'Conventional Deadlift'], ['glutes', 'hams'], ['quads', 'uback', 'forearms'], 'GluteusMaximus/BBDeadlift'],
  [['Sumo Deadlift'], ['glutes', 'quads'], ['hams', 'uback', 'forearms'], 'ErectorSpinae/BBSumoDeadlift'],
  [['Barbell Pullover'], ['lats', 'chest'], ['triceps']],
  [['Cable Pullover'], ['lats'], ['triceps']],
  [['Dumbbell Pullover'], ['chest', 'lats'], ['triceps']],
  [['Inverted Row', 'Bodyweight Row', 'Australian Pull-Up'], ['uback', 'lats'], ['biceps', 'rdelt'], '', BW],
  [['Meadows Row'], ['lats', 'uback'], ['biceps', 'rdelt'], '', SIDE],
  [['Seal Row'], ['uback', 'lats'], ['rdelt', 'biceps']],
  [['Rack Pull'], ['uback', 'glutes'], ['hams', 'forearms']],
  [['Back Extension', 'Hyperextension', '45 Degree Back Extension'], ['glutes', 'hams'], [], '', BW],
  [['Dead Hang', 'Bar Hang'], ['forearms'], ['lats'], '', HOLD],
  [["Farmer's Carry", 'Farmers Carry', 'Farmer Walk'], ['forearms', 'uback'], ['abs'], '', HOLD],
  [['Neutral-Grip Pull-Up', 'Hammer-Grip Pull-Up'], ['lats'], ['biceps', 'uback'], '', BW],
  [['Close-Grip Lat Pulldown', 'Close-Grip Pulldown'], ['lats'], ['biceps', 'uback'], 'LatissimusDorsi/CBCloseGripPulldown'],
  [['Neutral-Grip Lat Pulldown', 'Neutral-Grip Pulldown'], ['lats'], ['biceps', 'uback'], 'LatissimusDorsi/CBParallelGripPulldown'],
  [['Underhand Lat Pulldown', 'Reverse-Grip Lat Pulldown', 'Underhand Pulldown'], ['lats'], ['biceps', 'uback'], 'LatissimusDorsi/CBUnderhandPulldown'],
  [['Single-Arm Lat Pulldown'], ['lats'], ['biceps', 'uback'], '', SIDE],
  [['Pullover Machine', 'Machine Pullover'], ['lats'], ['triceps'], 'LatissimusDorsi/LVPullover'],
  [['T-Bar Row'], ['uback', 'lats'], ['rdelt', 'biceps'], 'BackGeneral/LVTBarRow'],
  [['Machine Chest Supported Row', 'Seated Machine Row'], ['uback', 'lats'], ['rdelt', 'biceps'], 'BackGeneral/LVSeatedRow'],
  [['Chest-Supported Dumbbell Row', 'Incline Dumbbell Row'], ['uback', 'lats'], ['rdelt', 'biceps'], 'BackGeneral/DBLyingRow'],
  [['Machine High Row', 'High Row'], ['lats', 'uback'], ['rdelt', 'biceps'], 'BackGeneral/LVSeatedHighRow'],
  [['Machine Low Row', 'Low Row'], ['uback', 'lats'], ['rdelt', 'biceps'], 'BackGeneral/LVSeatedLowRow'],
  [['Single-Arm Cable Row', 'One-Arm Cable Row'], ['lats', 'uback'], ['rdelt', 'biceps'], '', SIDE],
  [['Underhand Barbell Row', 'Reverse-Grip Row', 'Yates Row'], ['uback', 'lats'], ['rdelt', 'biceps'], 'BackGeneral/BBUnderhandBentOverRow'],
  [['Smith Machine Row', 'Smith Row'], ['uback', 'lats'], ['rdelt', 'biceps'], 'BackGeneral/SMBentOverRow'],
  [['Dumbbell Shrug'], ['uback'], ['forearms'], 'TrapeziusUpper/DBShrug'],
  [['Trap Bar Shrug', 'Hex Bar Shrug'], ['uback'], ['forearms'], 'TrapeziusUpper/TBShrug'],
  [['Cable Shrug'], ['uback'], ['forearms'], 'TrapeziusUpper/CBShrug'],
  // Arms
  [['Barbell Curl', 'EZ-Bar Curl', 'EZ Bar Curl'], ['biceps'], ['forearms'], 'Biceps/BBCurl'],
  [['Dumbbell Curl', 'Bicep Curl', 'Biceps Curl'], ['biceps'], ['forearms'], 'Biceps/DBCurl'],
  [['Hammer Curl'], ['biceps'], ['forearms'], 'Brachioradialis/DBHammerCurl'],
  [['Preacher Curl'], ['biceps'], [], 'Brachialis/BBPreacherCurl'],
  [['Cable Curl'], ['biceps'], [], 'Biceps/CBCurl'],
  [['Tricep Pushdown', 'Triceps Pushdown', 'Cable Pushdown', 'Rope Pushdown'], ['triceps'], [], 'Triceps/CBPushdown'],
  [['Skull Crusher', 'Lying Triceps Extension'], ['triceps'], [], 'Triceps/BBLyingTriExtSC'],
  [['Overhead Tricep Extension', 'Overhead Triceps Extension'], ['triceps'], [], 'Triceps/CBTriExt'],
  [['Close-Grip Bench Press', 'Close Grip Bench'], ['triceps', 'chest'], ['fdelt'], 'Triceps/BBCloseGripBenchPress'],
  [['Wrist Curl'], ['forearms'], [], 'WristFlexors/BBWristCurl'],
  [['Reverse Curl'], ['forearms'], ['biceps'], 'Brachioradialis/BBReverseCurl'],
  [['Concentration Curl'], ['biceps'], [], '', SIDE],
  [['Spider Curl'], ['biceps'], []],
  [['Bayesian Curl', 'Behind-the-Body Cable Curl'], ['biceps'], [], '', SIDE],
  [['Triceps Kickback', 'Tricep Kickback'], ['triceps'], [], '', SIDE],
  [['JM Press'], ['triceps'], ['chest']],
  [['Bench Dip', 'Bench Dips'], ['triceps'], ['chest', 'fdelt'], '', BW],
  [['Incline Dumbbell Curl', 'Incline Curl'], ['biceps'], ['forearms'], 'Biceps/DBInclineCurl'],
  [['Dumbbell Preacher Curl'], ['biceps'], [], 'Brachialis/DBPreacherCurl', SIDE],
  [['Machine Preacher Curl'], ['biceps'], [], 'Brachialis/LVPreacherCurl'],
  [['Machine Curl', 'Machine Bicep Curl'], ['biceps'], [], 'Biceps/LVCurl'],
  [['Cable Hammer Curl', 'Rope Hammer Curl', 'Rope Curl'], ['biceps'], ['forearms'], 'Brachioradialis/CBHammerCurl'],
  [['Cable Reverse Curl'], ['forearms'], ['biceps'], 'Brachioradialis/CBReverseCurl'],
  [['Zottman Curl'], ['biceps', 'forearms'], []],
  [['Reverse Wrist Curl', 'Wrist Extension'], ['forearms'], [], 'WristExtensors/BBReverseWristCurl'],
  [['Grip Machine', 'Gripper', 'Hand Gripper'], ['forearms'], [], 'WristFlexors/LVGrip'],
  [['Dumbbell Skull Crusher', 'Dumbbell Lying Triceps Extension'], ['triceps'], [], 'Triceps/DBLyingTriExt'],
  [['Dumbbell Overhead Tricep Extension', 'Dumbbell Overhead Triceps Extension'], ['triceps'], [], 'Triceps/DBTriExt'],
  [['Single-Arm Tricep Pushdown', 'Single-Arm Pushdown', 'One-Arm Pushdown'], ['triceps'], [], 'Triceps/CBOneArmPushdown', SIDE],
  [['Machine Tricep Extension', 'Machine Triceps Extension'], ['triceps'], [], 'Triceps/LVTriExt'],
  [['Machine Dip', 'Seated Dip Machine', 'Triceps Dip Machine'], ['triceps'], ['chest', 'fdelt'], 'Triceps/LVTriDip'],
  // Legs
  [['Squat', 'Back Squat', 'Barbell Squat'], ['quads', 'glutes'], [], 'Quadriceps/BBSquat'],
  [['Front Squat'], ['quads'], ['glutes', 'abs'], 'Quadriceps/BBFrontSquat'],
  [['Hack Squat'], ['quads'], ['glutes'], 'Quadriceps/SLHackSquat'],
  [['Leg Press'], ['quads'], ['glutes'], 'Quadriceps/SL45LegPress'],
  [['Bulgarian Split Squat', 'Split Squat'], ['quads', 'glutes'], [], 'Quadriceps/DBSingleLegSplitSquat', SIDE],
  [['Lunge', 'Walking Lunge', 'Lunges'], ['quads', 'glutes'], [], 'Quadriceps/DBLunge'],
  [['Leg Extension'], ['quads'], [], 'Quadriceps/LVLegExtension'],
  [['Romanian Deadlift', 'RDL', 'Stiff-Leg Deadlift'], ['hams', 'glutes'], ['uback', 'forearms'], 'OlympicLifts/RomanianDeadlift'],
  [['Good Morning'], ['hams'], ['glutes'], 'Hamstrings/BBGoodMorning'],
  [['Leg Curl', 'Hamstring Curl'], ['hams'], [], 'Hamstrings/LVLyingLegCurl'],
  [['Hip Thrust', 'Barbell Hip Thrust'], ['glutes'], ['hams'], 'GluteusMaximus/BBHipThrust'],
  [['Glute Bridge'], ['glutes'], ['hams']],
  [['Calf Raise', 'Standing Calf Raise'], ['calves'], [], 'Gastrocnemius/BBStandingCalfRaise'],
  [['Goblet Squat'], ['quads', 'glutes'], ['abs']],
  [['Step-Up', 'Step Up', 'Dumbbell Step-Up'], ['quads', 'glutes'], ['hams'], '', SIDE],
  [['Reverse Nordic', 'Reverse Nordic Curl'], ['quads'], [], '', BW],
  [['Sissy Squat'], ['quads'], [], '', BW],
  [['Pistol Squat', 'Single-Leg Squat'], ['quads', 'glutes'], [], '', BW_SIDE],
  [['Wall Sit'], ['quads'], ['glutes'], '', HOLD],
  [['Nordic Hamstring Curl', 'Nordic Curl'], ['hams'], [], '', BW],
  [['Single-Leg Romanian Deadlift', 'Single-Leg RDL'], ['hams', 'glutes'], [], '', SIDE],
  [['Supine Bridge'], ['glutes'], ['hams'], '', BW],
  [['Single-Leg Glute Bridge'], ['glutes'], ['hams'], '', BW_SIDE],
  [['Banded Clamshell', 'Clamshell'], ['glutes'], [], '', BW_SIDE],
  [['Hip Abduction', 'Machine Hip Abduction'], ['glutes'], []],
  [['Cable Glute Kickback', 'Glute Kickback'], ['glutes'], ['hams'], '', SIDE],
  [['Single-Leg Calf Raise'], ['calves'], [], '', BW_SIDE],
  [['Trap Bar Deadlift', 'Hex Bar Deadlift'], ['quads', 'glutes'], ['hams', 'uback', 'forearms'], 'Quadriceps/TBSquat'],
  [['Smith Machine Squat', 'Smith Squat'], ['quads', 'glutes'], [], 'Quadriceps/SMSquat'],
  [['Safety Bar Squat', 'SSB Squat'], ['quads', 'glutes'], []],
  [['Box Squat'], ['quads', 'glutes'], []],
  [['Belt Squat'], ['quads', 'glutes'], []],
  [['Pendulum Squat'], ['quads'], ['glutes']],
  [['V-Squat', 'Machine V-Squat'], ['quads', 'glutes'], [], 'Quadriceps/LVVSquat'],
  [['Bodyweight Squat', 'Air Squat'], ['quads', 'glutes'], [], 'Quadriceps/BWSquat', BW],
  [['Reverse Lunge', 'Rear Lunge'], ['quads', 'glutes'], [], 'Quadriceps/DBRearLunge', SIDE],
  [['Single-Leg Press', 'Single-Leg Leg Press'], ['quads'], ['glutes'], '', SIDE],
  [['Single-Leg Extension', 'Single-Leg Leg Extension'], ['quads'], [], '', SIDE],
  [['Seated Leg Curl'], ['hams'], [], 'Hamstrings/LVSeatedLegCurl'],
  [['Lying Leg Curl', 'Prone Leg Curl'], ['hams'], [], 'Hamstrings/LVLyingLegCurl'],
  [['Standing Leg Curl'], ['hams'], [], 'Hamstrings/LVStandingLegCurl', SIDE],
  [['Glute-Ham Raise', 'GHR'], ['hams'], ['glutes'], 'Hamstrings/BWGluteHamRaiseHips', BW],
  [['Dumbbell Romanian Deadlift', 'Dumbbell RDL', 'DB RDL'], ['hams', 'glutes'], ['uback', 'forearms'], 'Hamstrings/DBStrBackStrLegDeadlift'],
  [['Cable Pull-Through', 'Pull-Through'], ['glutes'], ['hams']],
  [['Kettlebell Swing', 'KB Swing'], ['glutes', 'hams'], []],
  [['Reverse Hyperextension', 'Reverse Hyper'], ['glutes'], ['hams'], 'GluteusMaximus/LVReverseHyperextension'],
  [['Machine Hip Thrust', 'Glute Drive'], ['glutes'], ['hams']],
  [['Smith Machine Hip Thrust'], ['glutes'], ['hams']],
  [['Single-Leg Hip Thrust'], ['glutes'], ['hams'], '', BW_SIDE],
  [['Cable Hip Abduction'], ['glutes'], [], 'HipAbductor/CBHipAbduction', SIDE],
  [['Seated Calf Raise'], ['calves'], [], 'Soleus/LVSeatedCalfRaise'],
  [['Leg Press Calf Raise', 'Calf Press'], ['calves'], [], 'Gastrocnemius/SL45CalfPress'],
  [['Smith Machine Calf Raise'], ['calves'], [], 'Gastrocnemius/SMStandingCalfRaise'],
  [['Donkey Calf Raise'], ['calves'], [], 'Gastrocnemius/LVDonkeyCalfRaise'],
  // Abs
  [['Hanging Leg Raise'], ['abs'], [], 'HipFlexors/BWHangingLegRaiseAbStrap', BW],
  [['Cable Crunch'], ['abs'], [], 'RectusAbdominis/CBKneelingCrunch'],
  [['Crunch', 'Sit-Up', 'Situp'], ['abs'], [], 'RectusAbdominis/BWCrunch', BW],
  [['Ab Wheel Rollout', 'Ab Wheel'], ['abs'], [], '', BW],
  [['Plank', 'Front Plank'], ['abs'], [], 'RectusAbdominis/BWFrontPlank', HOLD],
  [['Side Plank'], ['abs'], [], '', HOLD_SIDE],
  [['Hollow Body Hold', 'Hollow Hold'], ['abs'], [], '', HOLD],
  [['Supine TVA Bracing', 'Transversus Abdominis Bracing', 'TVA Bracing', 'Supine Transversus Abdominis Bracing', 'Abdominal Bracing'], ['abs'], [], '', HOLD],
  [['Bird Dog'], ['abs'], ['glutes'], '', BW_SIDE],
  [['Dead Bug'], ['abs'], [], '', BW_SIDE],
  [['Pallof Press'], ['abs'], [], '', SIDE],
  [['Reverse Crunch'], ['abs'], [], '', BW],
  [['Russian Twist'], ['abs'], []],
  [['L-Sit'], ['abs'], ['triceps'], '', HOLD],
  [['Machine Crunch', 'Ab Crunch Machine'], ['abs'], [], 'RectusAbdominis/LVSeatedCrunch'],
  [['Decline Sit-Up', 'Incline Sit-Up'], ['abs'], [], 'RectusAbdominis/WtInclineSitUp', BW],
  [['Hanging Knee Raise'], ['abs'], [], '', BW],
  [["Captain's Chair Leg Raise", 'Captains Chair', 'Vertical Leg Raise'], ['abs'], [], 'HipFlexors/BWVerticalLegRaise', BW],
  [['Lying Leg Raise', 'Leg Raise'], ['abs'], [], 'HipFlexors/BWLyingLegRaise', BW],
  [['V-Up'], ['abs'], [], '', BW],
  [['Bicycle Crunch'], ['abs'], [], 'Obliques/BWTwistingCrunch', BW],
  [['Cable Woodchop', 'Woodchop', 'Cable Twist'], ['abs'], [], 'Obliques/CBTwist', SIDE],
  [['Side Bend', 'Dumbbell Side Bend'], ['abs'], [], 'Obliques/DBSideBend', SIDE],
  [['Suitcase Carry'], ['abs', 'forearms'], ['uback'], '', HOLD_SIDE],
];

// The original six muscle groups, used to convert old settings and backups.
export const OLD_GROUPS = {
  chest: ['chest'], back: ['lats', 'uback'], arms: ['biceps', 'triceps'],
  legs: ['quads', 'hams', 'glutes'], shoulders: ['fdelt', 'sdelt', 'rdelt'], abs: ['abs'],
};
