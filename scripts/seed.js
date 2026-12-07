/**
 * Seeds the database with sample data for development and demos:
 *   - 10 citizens, one per district, who file the complaints
 *   - 25 officers: 3 in each large metro district, 2 in each other district
 *   - 50 complaints, 5 per district, each in a department that has an officer in that district
 *
 * Usage (from the project root):
 *   npm run seed                 add the seed data (stops if it is already there)
 *   npm run seed -- --reset      remove the old seed data, then add it again
 *   npm run seed -- --clean      remove the seed data only
 *   npm run seed -- --dry-run    build and validate the data without connecting to the database
 *
 * Every seeded user and officer has an @seed.urbancare.test email. --reset and --clean delete only
 * those records and the complaints filed by seeded users, so real data is never deleted.
 */
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env"), quiet: true });

const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const connectDB = require("../src/config/db.js");
const User = require("../src/models/user.js");
const Officer = require("../src/models/officers.js");
const Complaint = require("../src/models/complaint.js");

const SEED_DOMAIN = "seed.urbancare.test";
const SEED_EMAIL = /@seed\.urbancare\.test$/;
const CITIZEN_PASSWORD = "Citizen@123";
const OFFICER_PASSWORD = "Officer@123";
const COMPLAINTS_PER_DISTRICT = 5;

// Department names double as complaint categories (Officer.department enum and the
// frontend's complaintCategory.js). "Public Infrastructure" is not seeded because no
// officer department matches it.
const SANITATION = "Sanitation & Garbage";
const STREET_LIGHT = "Street Light & Electricity";
const ROADS = "Traffic & Roads";
const PARKS = "Parks & Public Spaces";
const ANIMALS = "Animal Issues";
const WATER = "Water Supply & Drainage";
const NOISE = "Noise & Pollution";
const SAFETY = "Safety & Emergency";
const HEALTH = "Public Health & Hygiene";

// [subCategory, priority, description]. Sub-categories match the frontend list;
// {place} is replaced by the complaint's locality.
const ISSUES = {
  [SANITATION]: [
    ["Garbage not collected", "Medium", "Garbage has not been collected from our lane in {place} for 4 days. Bags are piling up and stray dogs are tearing them open."],
    ["Overflowing dustbins", "Medium", "The community dustbin near the market in {place} is overflowing onto the road. The smell is very bad, especially in the evening."],
    ["Illegal dumping", "Medium", "Construction debris and household waste are being dumped at night on the empty plot behind {place}."],
    ["Drain blockage", "High", "The roadside drain in {place} is choked with plastic and silt, so dirty water stands on the road after every rain."],
  ],
  [STREET_LIGHT]: [
    ["Street light not working", "Medium", "Three street lights in a row on the main road in {place} have not worked for a week. The stretch is completely dark at night."],
    ["Hanging wires", "High", "Electric wires are hanging low from a pole near the bus stop in {place}, almost at head height. This is dangerous for pedestrians."],
    ["Flickering light", "Low", "The street light outside the park gate in {place} keeps flickering all night."],
    ["Electric pole damaged", "High", "An electric pole in {place} is tilted and cracked at the base after a vehicle hit it."],
  ],
  [ROADS]: [
    ["Potholes", "High", "There are several deep potholes on the main road in {place}. Two-wheelers have skidded here and it gets worse when it rains."],
    ["Broken traffic signal", "High", "The traffic signal at the main crossing in {place} has not worked for two days, causing long jams during peak hours."],
    ["Illegal parking", "Medium", "Cars are parked on both sides of the narrow road in {place}, blocking ambulances and school buses."],
    ["Missing road signs", "Low", "The speed breaker near the school in {place} has no sign or paint, and vehicles hit it at full speed."],
  ],
  [PARKS]: [
    ["Park not maintained", "Low", "The neighbourhood park in {place} has overgrown grass and broken walking paths. It has not been cleaned in weeks."],
    ["Broken benches", "Low", "Most benches in the park in {place} are broken, and senior citizens have nowhere to sit."],
    ["Damaged play equipment", "Medium", "The swing chain in the children's play area in {place} is broken and the slide has sharp edges. Children could get hurt."],
    ["No lighting in park", "Medium", "None of the lights in the park in {place} work, so it is dark and unsafe after 7 pm."],
  ],
  [ANIMALS]: [
    ["Stray dog issue", "High", "A pack of stray dogs in {place} chases two-wheelers and has bitten a child. Residents are afraid to walk at night."],
    ["Cattle on road", "Medium", "Cattle sit in the middle of the main road in {place} every evening, causing jams and near-accidents."],
    ["Dead animal on road", "Medium", "A dead dog has been lying by the roadside in {place} since yesterday and has started to smell."],
  ],
  [WATER]: [
    ["Water leakage", "Medium", "A water pipeline is leaking on the main road in {place}. Clean water has been flowing onto the street for three days."],
    ["No water supply", "High", "Our block in {place} has had no municipal water supply for two days. Residents are buying tanker water."],
    ["Dirty water", "High", "Tap water in {place} has been coming out brown and smelly since last week."],
    ["Water logging", "Medium", "The low-lying road in {place} floods knee-deep after even light rain, and vehicles break down in it."],
  ],
  [NOISE]: [
    ["Loud noise (DJ, construction)", "Medium", "Construction work in {place} carries on past midnight with heavy machinery, and residents cannot sleep."],
    ["Burning garbage", "Medium", "Garbage is burnt in the open behind the market in {place} every morning, and the smoke fills nearby homes."],
    ["Dust pollution", "Low", "Road digging in {place} has been left half done and dust covers the whole area. Many residents have breathing problems."],
  ],
  [SAFETY]: [
    ["Open manhole", "High", "A manhole on the footpath in {place} has no cover. Someone could fall in, especially at night."],
    ["Fallen tree", "High", "A large tree fell across the road in {place} in last night's storm and is blocking one lane."],
    ["Unsafe construction", "High", "A building under construction in {place} has no safety net, and bricks have fallen onto the footpath."],
  ],
  [HEALTH]: [
    ["Mosquito breeding", "High", "Stagnant water on the empty plot in {place} is breeding mosquitoes, and several dengue cases have been reported nearby."],
    ["Dirty public toilets", "Medium", "The public toilet near the bus stand in {place} has not been cleaned in days and has no water."],
    ["Unhygienic food stalls", "Medium", "Food stalls outside the market in {place} cook next to an open drain, with flies everywhere."],
  ],
};

// 3 officers in large metro districts, 2 elsewhere; each officer covers one department.
// District and state names match src/utils/statesAndDistrict.js. The officer's zone is the district.
const DISTRICTS = [
  {
    district: "New Delhi", state: "Delhi (NCT)", citizen: ["Arjun Mehta", "Male"],
    officers: [["Rajesh Kumar", SANITATION], ["Neha Malhotra", ROADS], ["Amit Saxena", NOISE]],
    localities: [["Connaught Place", "110001"], ["Lodhi Colony", "110003"], ["Chanakyapuri", "110021"], ["Gole Market", "110001"], ["Sarojini Nagar", "110023"]],
  },
  {
    district: "Pune", state: "Maharashtra", citizen: ["Sneha Joshi", "Female"],
    officers: [["Sachin Kulkarni", WATER], ["Pooja Deshmukh", ROADS], ["Rahul Patil", ANIMALS]],
    localities: [["Kothrud", "411038"], ["Baner", "411045"], ["Hadapsar", "411028"], ["Viman Nagar", "411014"], ["Shivajinagar", "411005"]],
  },
  {
    district: "Hyderabad", state: "Telangana", citizen: ["Venkat Naidu", "Male"],
    officers: [["Srinivas Reddy", STREET_LIGHT], ["Lakshmi Rao", SANITATION], ["Farhan Ali", HEALTH]],
    localities: [["Banjara Hills", "500034"], ["Ameerpet", "500016"], ["Begumpet", "500016"], ["Mehdipatnam", "500028"], ["Himayatnagar", "500029"]],
  },
  {
    district: "Chennai", state: "Tamil Nadu", citizen: ["Priya Krishnan", "Female"],
    officers: [["Karthik Subramanian", WATER], ["Divya Ramesh", SAFETY], ["Senthil Kumar", SANITATION]],
    localities: [["T. Nagar", "600017"], ["Adyar", "600020"], ["Mylapore", "600004"], ["Anna Nagar", "600040"], ["Egmore", "600008"]],
  },
  {
    district: "Kolkata", state: "West Bengal", citizen: ["Ankit Ghosh", "Male"],
    officers: [["Arindam Banerjee", PARKS], ["Riya Chatterjee", WATER], ["Sourav Das", HEALTH]],
    localities: [["Park Street", "700016"], ["Ballygunge", "700019"], ["Shyambazar", "700004"], ["Behala", "700034"], ["Esplanade", "700069"]],
  },
  {
    district: "Ahmedabad", state: "Gujarat", citizen: ["Meera Desai", "Female"],
    officers: [["Hardik Patel", ROADS], ["Nisha Shah", STREET_LIGHT]],
    localities: [["Navrangpura", "380009"], ["Satellite", "380015"], ["Maninagar", "380008"], ["Vastrapur", "380015"], ["Bopal", "380058"]],
  },
  {
    district: "Lucknow", state: "Uttar Pradesh", citizen: ["Rohit Mishra", "Male"],
    officers: [["Vivek Srivastava", SANITATION], ["Ayesha Siddiqui", ANIMALS]],
    localities: [["Hazratganj", "226001"], ["Gomti Nagar", "226010"], ["Aliganj", "226024"], ["Indira Nagar", "226016"], ["Aminabad", "226018"]],
  },
  {
    district: "Jaipur", state: "Rajasthan", citizen: ["Simran Kaur", "Female"],
    officers: [["Manish Sharma", PARKS], ["Kavita Rathore", NOISE]],
    localities: [["Malviya Nagar", "302017"], ["Vaishali Nagar", "302021"], ["C-Scheme", "302001"], ["Mansarovar", "302020"], ["Raja Park", "302004"]],
  },
  {
    district: "Bhopal", state: "Madhya Pradesh", citizen: ["Nikhil Jain", "Male"],
    officers: [["Alok Verma", STREET_LIGHT], ["Shweta Tiwari", SAFETY]],
    localities: [["MP Nagar", "462011"], ["Arera Colony", "462016"], ["Kolar Road", "462042"], ["TT Nagar", "462003"], ["Shahpura", "462039"]],
  },
  {
    district: "Dehradun", state: "Uttarakhand", citizen: ["Ritu Bhandari", "Female"],
    officers: [["Deepak Negi", ROADS], ["Anjali Bisht", WATER]],
    localities: [["Rajpur Road", "248001"], ["Clement Town", "248002"], ["Prem Nagar", "248007"], ["Sahastradhara Road", "248013"], ["Ballupur", "248001"]],
  },
];

const STREETS = ["Main Road", "Market Road", "Station Road", "Church Road", "Gandhi Marg", "Nehru Street", "2nd Cross Road", "Lake View Road"];
const LANDMARKS = ["the main market", "the bus stop", "the government school", "the post office", "the community hall", "the petrol pump", "the primary health centre", "the water tank"];

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// Seeded random numbers, so every run produces the same data
const mulberry32 = (a) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const emailFor = (name) => `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@${SEED_DOMAIN}`;
const pad3 = (n) => String(n).padStart(3, "0");

// Older complaints are mostly finished; recent ones are mostly still open
const pickStatus = (daysAgo, r) => {
  if (daysAgo >= 25) return r < 0.6 ? "Resolved" : r < 0.85 ? "Closed" : "In Progress";
  if (daysAgo >= 8) return r < 0.4 ? "Resolved" : r < 0.8 ? "In Progress" : "Pending";
  return r < 0.65 ? "Pending" : "In Progress";
};

// Builds plain documents with pre-set _ids so complaints can reference users and officers.
const buildSeedData = () => {
  const rng = mulberry32(2026);
  const rngInt = (min, max) => min + Math.floor(rng() * (max - min + 1));
  const now = Date.now();
  const latest = now - 10 * MINUTE;
  const at = (t) => new Date(Math.min(t, latest));
  const issueCounter = {};

  const users = [];
  const officers = [];
  const complaints = [];

  DISTRICTS.forEach((d, di) => {
    const [homeLocality, homePincode] = d.localities[0];
    const joinedAt = new Date(now - 90 * DAY);

    const citizen = {
      _id: new mongoose.Types.ObjectId(),
      name: d.citizen[0],
      gender: d.citizen[1],
      email: emailFor(d.citizen[0]),
      mobile: `9000000${pad3(di + 1)}`,
      password: CITIZEN_PASSWORD,
      address1: `House No. ${12 + di * 7}, ${STREETS[di % STREETS.length]}`,
      address2: homeLocality,
      state: d.state,
      district: d.district,
      city: d.district,
      pincode: homePincode,
      createdAt: joinedAt,
      updatedAt: joinedAt,
    };
    users.push(citizen);

    const districtOfficers = d.officers.map(([name, department]) => {
      const officer = {
        _id: new mongoose.Types.ObjectId(),
        name,
        email: emailFor(name),
        mobile: `8000000${pad3(officers.length + 1)}`,
        password: OFFICER_PASSWORD,
        department,
        zone: d.district,
        isActive: true,
        createdAt: new Date(now - 75 * DAY),
        updatedAt: new Date(now - 75 * DAY),
      };
      officers.push(officer);
      return officer;
    });

    for (let j = 0; j < COMPLAINTS_PER_DISTRICT; j++) {
      const officer = districtOfficers[j % districtOfficers.length];
      const dept = officer.department;
      const issues = ISSUES[dept];
      const n = issueCounter[dept] = (issueCounter[dept] || 0) + 1;
      const [subCategory, priority, text] = issues[(n - 1) % issues.length];
      const [locality, pincode] = d.localities[j % d.localities.length];

      const daysAgo = rngInt(0, 59);
      const createdMs = now - daysAgo * DAY - rngInt(1, 12) * HOUR;
      const status = pickStatus(daysAgo, rng());

      const assignedAt = at(createdMs + rngInt(2, 30) * HOUR);
      const resolvedAt = at(assignedAt.getTime() + rngInt(1, 9) * DAY);
      const closedAt = at(resolvedAt.getTime() + rngInt(1, 3) * DAY);

      const adminNotes = [];
      if (status !== "Pending") {
        adminNotes.push({ text: `Assigned to ${officer.name} (${dept}).`, createdAt: assignedAt });
      }
      if (status === "Resolved" || status === "Closed") {
        adminNotes.push({ text: "Work completed and verified on site.", createdAt: resolvedAt });
      }
      if (status === "Closed") {
        adminNotes.push({ text: "Closed after the citizen confirmed the fix.", createdAt: closedAt });
      }

      const lastUpdate = {
        Pending: new Date(createdMs),
        "In Progress": assignedAt,
        Resolved: resolvedAt,
        Closed: closedAt,
      }[status];

      complaints.push({
        user: citizen._id,
        category: dept,
        subCategory,
        description: text.replace("{place}", locality),
        addressLine1: `${rngInt(1, 250)}, ${STREETS[rngInt(0, STREETS.length - 1)]}`,
        addressLine2: locality,
        city: d.district,
        state: d.state,
        pincode,
        exactLocation: `Near ${LANDMARKS[rngInt(0, LANDMARKS.length - 1)]}, ${locality}`,
        priority,
        images: [],
        videos: [],
        assignedOfficer: status === "Pending" ? null : officer._id,
        adminNotes,
        status,
        resolvedAt: status === "Resolved" || status === "Closed" ? resolvedAt : undefined,
        createdAt: new Date(createdMs),
        updatedAt: lastUpdate,
      });
    }
  });

  return { users, officers, complaints };
};

const countBy = (items, key) =>
  items.reduce((acc, item) => ({ ...acc, [item[key]]: (acc[item[key]] || 0) + 1 }), {});

const printSummary = ({ users, officers, complaints }) => {
  console.log(`\nCitizens:   ${users.length}  (password: ${CITIZEN_PASSWORD})`);
  console.log(`Officers:   ${officers.length}  (password: ${OFFICER_PASSWORD})`);
  console.log(`Complaints: ${complaints.length}`);
  console.log("  by status:", countBy(complaints, "status"));
  console.log("\nOfficers per district:");
  for (const d of DISTRICTS) {
    const list = officers.filter((o) => o.zone === d.district);
    console.log(`  ${d.district} (${list.length}): ${list.map((o) => `${o.name} [${o.department}]`).join(", ")}`);
  }
  console.log(`\nAll seeded accounts use @${SEED_DOMAIN} emails, e.g. ${users[0].email} / ${officers[0].email}`);
};

const validateSeedData = ({ users, officers, complaints }) => {
  const errors = [
    ...users.map((u) => new User(u).validateSync()),
    ...officers.map((o) => new Officer(o).validateSync()),
    ...complaints.map((c) => new Complaint(c).validateSync()),
  ].filter(Boolean);
  if (errors.length) {
    throw new Error(`Seed data failed validation:\n${errors.map((e) => e.message).join("\n")}`);
  }
};

const removeSeedData = async () => {
  const userIds = (await User.find({ email: SEED_EMAIL }).select("_id")).map((u) => u._id);
  const officerIds = (await Officer.find({ email: SEED_EMAIL }).select("_id")).map((o) => o._id);

  const complaints = await Complaint.deleteMany({ user: { $in: userIds } });
  // Real complaints an admin assigned to a seeded officer are kept, just unassigned
  const unassigned = await Complaint.updateMany(
    { assignedOfficer: { $in: officerIds } },
    { $set: { assignedOfficer: null } }
  );
  const officers = await Officer.deleteMany({ _id: { $in: officerIds } });
  const users = await User.deleteMany({ _id: { $in: userIds } });

  console.log(
    `Removed seed data: ${users.deletedCount} citizens, ${officers.deletedCount} officers, ` +
      `${complaints.deletedCount} complaints (${unassigned.modifiedCount} other complaints unassigned)`
  );
};

// Saved one by one with { timestamps: false } so the pre-save hooks run (officer password
// hashing, complaint ID generation) and the back-dated createdAt/updatedAt are kept.
const insertSeedData = async ({ users, officers, complaints }) => {
  const citizenHash = await bcrypt.hash(CITIZEN_PASSWORD, 10);
  for (const u of users) await new User({ ...u, password: citizenHash }).save({ timestamps: false });
  for (const o of officers) await new Officer(o).save({ timestamps: false });
  for (const c of complaints) await new Complaint(c).save({ timestamps: false });
};

const main = async () => {
  const args = new Set(process.argv.slice(2));
  const data = buildSeedData();
  validateSeedData(data);

  if (args.has("--dry-run")) {
    console.log("Dry run: data built and validated, database not touched.");
    printSummary(data);
    return;
  }

  await connectDB();
  console.log(`Database: "${mongoose.connection.name}" on ${mongoose.connection.host}`);

  if (args.has("--clean") || args.has("--reset")) await removeSeedData();
  if (args.has("--clean")) return;

  const existing = (await User.exists({ email: SEED_EMAIL })) || (await Officer.exists({ email: SEED_EMAIL }));
  if (existing) {
    console.log("Seed data already exists. Run `npm run seed -- --reset` to replace it.");
    process.exitCode = 1;
    return;
  }

  await insertSeedData(data);
  console.log("Seed data added.");
  printSummary(data);
};

if (require.main === module) {
  main()
    .catch((error) => {
      console.error("Seed failed:", error.message);
      console.error("Run `npm run seed -- --reset` to clear any partial seed data and try again.");
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}

module.exports = { buildSeedData };
