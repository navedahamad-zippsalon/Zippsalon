import prisma from "../src/lib/prisma.js";
import bcrypt from "bcrypt";

async function main() {
  console.log("=== Starting Comprehensive ZippSalon Data Seeding ===");

  // 1. Password hashing
  const defaultPassword = "your-password";
  const hashedPassword = await bcrypt.hash(defaultPassword, 10);
  console.log("Password hash generated for 'your-password'");

  // 2. Load existing Masters
  const masters = await prisma.master.findMany({ where: { active: true } });
  const byType = {};
  for (const m of masters) {
    if (!byType[m.type]) byType[m.type] = [];
    byType[m.type].push(m);
  }

  const getMaster = (type, label) => {
    const list = byType[type] || [];
    const found = list.find((m) => m.label.toLowerCase() === label.toLowerCase());
    if (found) return found;
    return list[0]; // fallback
  };

  const stages = byType["stages"] || [];
  const sources = byType["sources"] || [];
  const cities = byType["cities"] || [];
  const lostReasons = byType["lost-reasons"] || [];
  const plans = byType["plans"] || [];

  console.log(`Loaded ${masters.length} master records from DB.`);

  // 3. Update existing users passwords and create missing roles
  const usersToSeed = [
    {
      email: "founder@example.com",
      name: "Founder",
      mobile: "1284292081",
      role: "FOUNDER",
      region: "Delhi NCR",
    },
    {
      email: "founder@zippsalon.com",
      name: "Mahendra Founder",
      mobile: "9999900001",
      role: "FOUNDER",
      region: "Delhi NCR",
    },
    {
      email: "postman.admin@example.com",
      name: "Admin User",
      mobile: "919900000103",
      role: "ADMIN",
      region: "Delhi NCR",
    },
    {
      email: "postman.saleshead@example.com",
      name: "Vikram Malhotra",
      mobile: "919900000101",
      role: "SALES_HEAD",
      region: "Mumbai",
    },
    {
      email: "postman.salesexec@example.com",
      name: "Aarav Sharma",
      mobile: "919900000102",
      role: "SALES_EXECUTIVE",
      region: "Delhi NCR",
    },
    {
      email: "yashraghuvanshi226@gmail.com",
      name: "Yash Raghuvanshi",
      mobile: "+917017288592",
      role: "SALES_EXECUTIVE",
      region: "Bengaluru",
    },
    {
      email: "rsm.north@zippsalon.com",
      name: "Rajesh Khanna",
      mobile: "9811223344",
      role: "REGIONAL_SALES_MANAGER",
      region: "Delhi NCR",
    },
    {
      email: "rsm.west@zippsalon.com",
      name: "Sunita Deshmukh",
      mobile: "9822334455",
      role: "REGIONAL_SALES_MANAGER",
      region: "Mumbai",
    },
    {
      email: "rsm.south@zippsalon.com",
      name: "Karthik Subramanian",
      mobile: "9833445566",
      role: "REGIONAL_SALES_MANAGER",
      region: "Bengaluru",
    },
    {
      email: "neha.patel@zippsalon.com",
      name: "Neha Patel",
      mobile: "9844556677",
      role: "SALES_EXECUTIVE",
      region: "Pune",
    },
    {
      email: "rohit.verma@zippsalon.com",
      name: "Rohit Verma",
      mobile: "9855667788",
      role: "SALES_EXECUTIVE",
      region: "Hyderabad",
    },
    {
      email: "exec1792841045985@zippsalon.com",
      name: "Pooja Mehta",
      mobile: "9841045985",
      role: "INSIDE_SALES_EXECUTIVE",
      region: "Delhi NCR",
    },
    {
      email: "bde@zippsalon.com",
      name: "Deepak Joshi",
      mobile: "9866778899",
      role: "BUSINESS_DEVELOPMENT_EXECUTIVE",
      region: "Chandigarh",
    },
    {
      email: "partner@zippsalon.com",
      name: "Riya Kapoor",
      mobile: "9877889900",
      role: "PARTNER_MANAGER",
      region: "Mumbai",
    },
    {
      email: "cs@zippsalon.com",
      name: "Amit Nair",
      mobile: "9888990011",
      role: "CUSTOMER_SUCCESS",
      region: "Bengaluru",
    },
  ];

  const userMap = new Map();

  for (const u of usersToSeed) {
    const existing = await prisma.user.findFirst({
      where: {
        OR: [{ email: u.email }, { mobile: u.mobile }],
      },
    });

    if (existing) {
      const updated = await prisma.user.update({
        where: { id: existing.id },
        data: {
          name: u.name,
          email: u.email,
          mobile: u.mobile,
          password: hashedPassword,
          role: u.role,
          region: u.region,
          isActive: true,
          isEmailVerified: true,
        },
      });
      userMap.set(u.email, updated);
    } else {
      const created = await prisma.user.create({
        data: {
          name: u.name,
          email: u.email,
          mobile: u.mobile,
          password: hashedPassword,
          role: u.role,
          region: u.region,
          isActive: true,
          isEmailVerified: true,
        },
      });
      userMap.set(u.email, created);
    }
  }

  // Also update any remaining existing users' password to "your-password"
  const allExistingUsers = await prisma.user.findMany();
  for (const eu of allExistingUsers) {
    if (!userMap.has(eu.email)) {
      await prisma.user.update({
        where: { id: eu.id },
        data: { password: hashedPassword, isActive: true, isEmailVerified: true },
      });
      userMap.set(eu.email, eu);
    }
  }

  console.log(`Updated and prepared ${userMap.size} users with password '${defaultPassword}'.`);

  // 4. Clean up previous test/scrap records from non-master tables
  console.log("Cleaning previous operational records (leads, meetings, tasks, proposals, etc.)...");
  await prisma.attachment.deleteMany();
  await prisma.leadNote.deleteMany();
  await prisma.leadTimeline.deleteMany();
  await prisma.leadChecklist.deleteMany();
  await prisma.proposal.deleteMany();
  await prisma.task.deleteMany();
  await prisma.meeting.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.target.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.lead.deleteMany();
  console.log("Cleaned previous operational tables.");

  const founderUser = userMap.get("founder@example.com");
  const salesHeadUser = userMap.get("postman.saleshead@example.com");
  const salesExec1 = userMap.get("postman.salesexec@example.com");
  const salesExec2 = userMap.get("yashraghuvanshi226@gmail.com");
  const salesExec3 = userMap.get("neha.patel@zippsalon.com");
  const salesExec4 = userMap.get("rohit.verma@zippsalon.com");

  const salesReps = [founderUser, salesExec1, salesExec2, salesExec3, salesExec4, salesHeadUser].filter(Boolean);

  // 5. Seed Leads across all stages
  const now = new Date("2026-11-06T12:00:00.000Z");

  const stageProbability = {
    "New Lead": 10,
    Contacted: 20,
    Qualified: 30,
    "Meeting Scheduled": 40,
    "Meeting Completed": 50,
    "Demo Scheduled": 55,
    "Demo Completed": 60,
    "Proposal Shared": 70,
    Negotiation: 80,
    "Verbal Confirmation": 90,
    "Agreement Sent": 95,
    "Payment Pending": 98,
    Won: 100,
    Lost: 0,
    Hold: 20,
  };

  const leadsConfig = [
    // 1. New Lead
    {
      salon: "Envi Salon & Spa - Lower Parel",
      owner: "Priya Sharma",
      mobile: "9820123401",
      email: "lowerparel@envisalon.com",
      address: "Shop 14, High Street Phoenix, Senapati Bapat Marg",
      state: "Maharashtra",
      cityName: "Mumbai",
      sourceName: "Website",
      stageName: "New Lead",
      priority: "HIGH",
      riskLevel: "LOW",
      expectedRevenue: 120000,
      monthlyRevenue: 850000,
      salonType: "Luxury Spa & Salon",
      staff: 14,
      branches: 2,
      currentSoftware: "Pen & Paper",
      competitor: "None",
      painPoints: "Manual appointment registers leading to double bookings and client no-shows.",
      requirements: "Automated WhatsApp appointment confirmations, cloud billing POS, staff attendance.",
      expectedCloseDate: new Date("2026-11-28"),
      lastFollowup: new Date("2026-11-04T10:00:00Z"),
      nextFollowup: new Date("2026-11-07T14:00:00Z"),
      gst: "27AAPCS1234F1Z5",
      pan: "AAPCS1234F",
      status: "ACTIVE",
    },
    {
      salon: "Toni&Guy Barber & Salon - Indiranagar",
      owner: "Rahul Nair",
      mobile: "9820123402",
      email: "indiranagar@toniandguy.in",
      address: "100 Feet Road, HAL 2nd Stage, Indiranagar",
      state: "Karnataka",
      cityName: "Bengaluru",
      sourceName: "Referral",
      stageName: "New Lead",
      priority: "MEDIUM",
      riskLevel: "LOW",
      expectedRevenue: 75000,
      monthlyRevenue: 520000,
      salonType: "Hair Studio & Barber",
      staff: 8,
      branches: 1,
      currentSoftware: "Excel Sheets",
      competitor: "Fresha",
      painPoints: "Excel files corrupting frequently; staff commission calculations take 2 days each month.",
      requirements: "Fast billing at checkout, stylist commission tracking, daily WhatsApp summary.",
      expectedCloseDate: new Date("2026-12-05"),
      lastFollowup: new Date("2026-11-05T11:00:00Z"),
      nextFollowup: new Date("2026-11-06T15:00:00Z"), // TODAY
      gst: "29BBBDT5678G1Z1",
      pan: "BBBDT5678G",
      status: "ACTIVE",
    },

    // 2. Contacted
    {
      salon: "Geetanjali Salon - Khan Market",
      owner: "Sanjay Kapoor",
      mobile: "9820123403",
      email: "khanmarket@geetanjalisalon.com",
      address: "Flat 42, Front Lane, Khan Market",
      state: "Delhi",
      cityName: "Delhi NCR",
      sourceName: "Cold Call",
      stageName: "Contacted",
      priority: "HIGH",
      riskLevel: "MEDIUM",
      expectedRevenue: 180000,
      monthlyRevenue: 1400000,
      salonType: "Premium Unisex Salon",
      staff: 22,
      branches: 3,
      currentSoftware: "Zenoti",
      competitor: "Zenoti",
      painPoints: "Zenoti subscription is exorbitantly expensive and their local support is unresponsive.",
      requirements: "Complete client history migration, multi-branch inventory sync, gift vouchers.",
      expectedCloseDate: new Date("2026-11-25"),
      lastFollowup: new Date("2026-11-05T16:00:00Z"),
      nextFollowup: new Date("2026-11-08T11:30:00Z"),
      gst: "07CCCFG9012H1Z3",
      pan: "CCCFG9012H",
      status: "ACTIVE",
    },
    {
      salon: "Looks Salon - Koregaon Park",
      owner: "Ananya Deshmukh",
      mobile: "9820123404",
      email: "kp@lookssalonpune.com",
      address: "Lane 6, Near Starbucks, Koregaon Park",
      state: "Maharashtra",
      cityName: "Pune",
      sourceName: "WhatsApp Campaign",
      stageName: "Contacted",
      priority: "MEDIUM",
      riskLevel: "LOW",
      expectedRevenue: 60000,
      monthlyRevenue: 600000,
      salonType: "Unisex Salon",
      staff: 10,
      branches: 1,
      currentSoftware: "Salonist",
      competitor: "Salonist",
      painPoints: "Slow POS checkout during peak weekend hours, crashes during payment gateway processing.",
      requirements: "Quick billing within 3 clicks, UPI QR code integration on checkout screen.",
      expectedCloseDate: new Date("2026-12-10"),
      lastFollowup: new Date("2026-11-03T14:00:00Z"),
      nextFollowup: new Date("2026-11-05T10:00:00Z"), // OVERDUE
      gst: "27DDDJK3456K1Z9",
      pan: "DDDJK3456K",
      status: "ACTIVE",
    },

    // 3. Qualified
    {
      salon: "Bounce Hair Lounge - Jubilee Hills",
      owner: "Kavita Reddy",
      mobile: "9820123405",
      email: "jubilee@bouncehair.com",
      address: "Road No 36, Opposite Metro Pillar 18, Jubilee Hills",
      state: "Telangana",
      cityName: "Hyderabad",
      sourceName: "Field Visit",
      stageName: "Qualified",
      priority: "HIGH",
      riskLevel: "LOW",
      expectedRevenue: 140000,
      monthlyRevenue: 950000,
      salonType: "Luxury Hair Lounge",
      staff: 16,
      branches: 2,
      currentSoftware: "Fresha",
      competitor: "Fresha",
      painPoints: "Fresha marketplace booking fees eating into margins; wants direct salon branding.",
      requirements: "White-label client booking page, custom salon domain, automated review collection.",
      expectedCloseDate: new Date("2026-11-22"),
      lastFollowup: new Date("2026-11-04T12:00:00Z"),
      nextFollowup: new Date("2026-11-06T16:30:00Z"), // TODAY
      gst: "36EEEPL7890M1Z2",
      pan: "EEEPL7890M",
      status: "ACTIVE",
    },
    {
      salon: "BBlunt Salon - Bandra West",
      owner: "Farhan Merchant",
      mobile: "9820123406",
      email: "bandra@bbluntsalon.in",
      address: "Perry Cross Road, Near Carter Road, Bandra West",
      state: "Maharashtra",
      cityName: "Mumbai",
      sourceName: "Website",
      stageName: "Qualified",
      priority: "HIGH",
      riskLevel: "LOW",
      expectedRevenue: 150000,
      monthlyRevenue: 1100000,
      salonType: "Celebrity Hair Studio",
      staff: 18,
      branches: 2,
      currentSoftware: "Vagaro",
      competitor: "Vagaro",
      painPoints: "US-based software lacks Indian tax compliance (GST e-invoicing and HSN codes).",
      requirements: "GST invoices with SAC codes, staff split tip distribution, VIP customer loyalty tier.",
      expectedCloseDate: new Date("2026-11-24"),
      lastFollowup: new Date("2026-11-05T17:00:00Z"),
      nextFollowup: new Date("2026-11-08T15:00:00Z"),
      gst: "27FFFMN1234N1Z6",
      pan: "FFFMN1234N",
      status: "ACTIVE",
    },

    // 4. Meeting Scheduled
    {
      salon: "Affinity Beauty Salon - GK 1",
      owner: "Simran Bhatia",
      mobile: "9820123407",
      email: "gk1@affinitysalon.in",
      address: "M Block Market, Greater Kailash 1",
      state: "Delhi",
      cityName: "Delhi NCR",
      sourceName: "Referral",
      stageName: "Meeting Scheduled",
      priority: "HIGH",
      riskLevel: "LOW",
      expectedRevenue: 90000,
      monthlyRevenue: 750000,
      salonType: "Bridal & Beauty Salon",
      staff: 12,
      branches: 1,
      currentSoftware: "Excel Sheets",
      competitor: "None",
      painPoints: "Bridal packages tracking is completely manual; lost track of advances and instalments.",
      requirements: "Package and membership management, advance payment ledger, OTP verification.",
      expectedCloseDate: new Date("2026-11-20"),
      lastFollowup: new Date("2026-11-04T15:00:00Z"),
      nextFollowup: new Date("2026-11-06T11:00:00Z"), // TODAY
      gst: "07GGGPQ5678R1Z8",
      pan: "GGGPQ5678R",
      status: "ACTIVE",
    },
    {
      salon: "Strands Salon & Spa - Sector 17",
      owner: "Harpreet Singh",
      mobile: "9820123408",
      email: "sec17@strandssalon.com",
      address: "SCO 45-46, Sector 17-C",
      state: "Punjab",
      cityName: "Chandigarh",
      sourceName: "Cold Call",
      stageName: "Meeting Scheduled",
      priority: "MEDIUM",
      riskLevel: "MEDIUM",
      expectedRevenue: 54000,
      monthlyRevenue: 450000,
      salonType: "Unisex Salon",
      staff: 9,
      branches: 1,
      currentSoftware: "Pen & Paper",
      competitor: "None",
      painPoints: "High product wastage in hair color mixing room, zero stock audit in place.",
      requirements: "Inventory consumption tracking per service, reorder alerts, low stock warnings.",
      expectedCloseDate: new Date("2026-11-26"),
      lastFollowup: new Date("2026-11-03T11:00:00Z"),
      nextFollowup: new Date("2026-11-07T12:00:00Z"),
      gst: "03HHHST9012T1Z4",
      pan: "HHHST9012T",
      status: "ACTIVE",
    },

    // 5. Meeting Completed
    {
      salon: "Truefitt & Hill - Colaba",
      owner: "Vikramaditya Singhania",
      mobile: "9820123409",
      email: "colaba@truefittandhill.in",
      address: "Bake House, Ground Floor, Colaba Causeway",
      state: "Maharashtra",
      cityName: "Mumbai",
      sourceName: "Website",
      stageName: "Meeting Completed",
      priority: "HIGH",
      riskLevel: "LOW",
      expectedRevenue: 160000,
      monthlyRevenue: 1200000,
      salonType: "Luxury Men Grooming & Barber",
      staff: 15,
      branches: 1,
      currentSoftware: "Zenoti",
      competitor: "Zenoti",
      painPoints: "Existing software takes 45 seconds to generate an invoice, annoying high net-worth clients.",
      requirements: "Ultra-fast iPad POS, customized membership cards, seamless luxury branding.",
      expectedCloseDate: new Date("2026-11-18"),
      lastFollowup: new Date("2026-11-05T12:00:00Z"),
      nextFollowup: new Date("2026-11-07T16:00:00Z"),
      gst: "27IIIUV3456V1Z0",
      pan: "IIIUV3456V",
      status: "ACTIVE",
    },
    {
      salon: "Green Trends Unisex - Whitefield",
      owner: "Ramesh Iyer",
      mobile: "9820123410",
      email: "whitefield@greentrends.in",
      address: "ITPL Main Road, Opposite Forum Shantiniketan",
      state: "Karnataka",
      cityName: "Bengaluru",
      sourceName: "Field Visit",
      stageName: "Meeting Completed",
      priority: "MEDIUM",
      riskLevel: "LOW",
      expectedRevenue: 85000,
      monthlyRevenue: 650000,
      salonType: "Unisex Salon Chain",
      staff: 11,
      branches: 2,
      currentSoftware: "Salonist",
      competitor: "Salonist",
      painPoints: "Salonist has poor customer support and lacks multi-staff split billing for combos.",
      requirements: "Combo service billing, automated staff commission ledger, SMS / WhatsApp alerts.",
      expectedCloseDate: new Date("2026-11-21"),
      lastFollowup: new Date("2026-11-04T18:00:00Z"),
      nextFollowup: new Date("2026-11-05T14:00:00Z"), // OVERDUE
      gst: "29JJJWX7890X1Z5",
      pan: "JJJWX7890X",
      status: "ACTIVE",
    },

    // 6. Demo Scheduled
    {
      salon: "Naturals Beauty Salon - HSR Layout",
      owner: "Deepa Venkat",
      mobile: "9820123411",
      email: "hsr@naturalssalon.com",
      address: "Sector 1, 27th Main Road, HSR Layout",
      state: "Karnataka",
      cityName: "Bengaluru",
      sourceName: "WhatsApp Campaign",
      stageName: "Demo Scheduled",
      priority: "HIGH",
      riskLevel: "LOW",
      expectedRevenue: 110000,
      monthlyRevenue: 800000,
      salonType: "Beauty & Spa Studio",
      staff: 14,
      branches: 2,
      currentSoftware: "Fresha",
      competitor: "Fresha",
      painPoints: "High Fresha commission charges per client booking; wants their own loyalty ecosystem.",
      requirements: "Points-based loyalty system, prepaid wallet for regular customers, automated birthday SMS.",
      expectedCloseDate: new Date("2026-11-16"),
      lastFollowup: new Date("2026-11-05T15:30:00Z"),
      nextFollowup: new Date("2026-11-06T14:00:00Z"), // TODAY
      gst: "29KKKYZ1234Z1Z7",
      pan: "KKKYZ1234Z",
      status: "ACTIVE",
    },
    {
      salon: "Studio 11 Spa - Gachibowli",
      owner: "Manish Chawla",
      mobile: "9820123412",
      email: "gachibowli@studio11.in",
      address: "Telecom Nagar, Above ICICI Bank, Gachibowli",
      state: "Telangana",
      cityName: "Hyderabad",
      sourceName: "Referral",
      stageName: "Demo Scheduled",
      priority: "MEDIUM",
      riskLevel: "MEDIUM",
      expectedRevenue: 48000,
      monthlyRevenue: 400000,
      salonType: "Hair & Nail Studio",
      staff: 7,
      branches: 1,
      currentSoftware: "Excel Sheets",
      competitor: "None",
      painPoints: "Salon owner struggles to see daily cash vs UPI reconciliation while traveling.",
      requirements: "Founder mobile live dashboard, daily P&L report, role-based access for reception staff.",
      expectedCloseDate: new Date("2026-11-23"),
      lastFollowup: new Date("2026-11-03T16:00:00Z"),
      nextFollowup: new Date("2026-11-08T17:00:00Z"),
      gst: "36LLLAA5678B1Z9",
      pan: "LLLAA5678B",
      status: "ACTIVE",
    },

    // 7. Demo Completed
    {
      salon: "YLG Salon - Koramangala",
      owner: "Divya Balakrishnan",
      mobile: "9820123413",
      email: "koramangala@ylgindia.com",
      address: "80 Feet Road, 4th Block, Koramangala",
      state: "Karnataka",
      cityName: "Bengaluru",
      sourceName: "Website",
      stageName: "Demo Completed",
      priority: "HIGH",
      riskLevel: "LOW",
      expectedRevenue: 175000,
      monthlyRevenue: 1300000,
      salonType: "Premium Women Beauty Salon",
      staff: 20,
      branches: 3,
      currentSoftware: "Zenoti",
      competitor: "Zenoti",
      painPoints: "Zenoti lacks flexible regional pricing across their Tier 1 vs Tier 2 salon branches.",
      requirements: "Centralised master catalogue with branch-level price overrides, staff roster management.",
      expectedCloseDate: new Date("2026-11-15"),
      lastFollowup: new Date("2026-11-05T18:00:00Z"),
      nextFollowup: new Date("2026-11-07T11:00:00Z"),
      gst: "29MMMCC9012D1Z1",
      pan: "MMMCC9012D",
      status: "ACTIVE",
    },
    {
      salon: "Juice Salon & Nail Bar - Khar West",
      owner: "Nikhil Advani",
      mobile: "9820123414",
      email: "khar@juicesalon.com",
      address: "14th Road, Off Linking Road, Khar West",
      state: "Maharashtra",
      cityName: "Mumbai",
      sourceName: "Field Visit",
      stageName: "Demo Completed",
      priority: "HIGH",
      riskLevel: "LOW",
      expectedRevenue: 95000,
      monthlyRevenue: 850000,
      salonType: "Trendy Salon & Nail Lounge",
      staff: 13,
      branches: 1,
      currentSoftware: "Pen & Paper",
      competitor: "Fresha",
      painPoints: "High nail art service customization causing billing delays and inventory mismatch.",
      requirements: "Custom service addons in POS, nail polish inventory tracking, digital consent forms.",
      expectedCloseDate: new Date("2026-11-17"),
      lastFollowup: new Date("2026-11-04T17:00:00Z"),
      nextFollowup: new Date("2026-11-06T17:30:00Z"), // TODAY
      gst: "27NNNEE3456F1Z3",
      pan: "NNNEE3456F",
      status: "ACTIVE",
    },

    // 8. Proposal Shared
    {
      salon: "Femina Flaunt Studio - Vasant Vihar",
      owner: "Ritu Mittal",
      mobile: "9820123415",
      email: "vasantvihar@feminaflaunt.in",
      address: "Basant Lok Community Centre, Vasant Vihar",
      state: "Delhi",
      cityName: "Delhi NCR",
      sourceName: "Referral",
      stageName: "Proposal Shared",
      priority: "HIGH",
      riskLevel: "LOW",
      expectedRevenue: 130000,
      monthlyRevenue: 1000000,
      salonType: "Luxury Studio & Spa",
      staff: 16,
      branches: 2,
      currentSoftware: "Fresha",
      competitor: "Fresha",
      painPoints: "Fresha lacks local Indian payment gateway integrations like Paytm QR & Razorpay POS.",
      requirements: "Razorpay smart terminal integration, automated client loyalty cashback.",
      expectedCloseDate: new Date("2026-11-14"),
      lastFollowup: new Date("2026-11-05T13:00:00Z"),
      nextFollowup: new Date("2026-11-07T15:00:00Z"),
      gst: "07OOOGG7890H1Z5",
      pan: "OOOGG7890H",
      status: "ACTIVE",
    },
    {
      salon: "Cut & Style Salon - Cyber City",
      owner: "Ashwin Oberoi",
      mobile: "9820123416",
      email: "cybercity@cutandstyle.in",
      address: "Building 10, DLF Cyber City, Sector 24",
      state: "Haryana",
      cityName: "Delhi NCR",
      sourceName: "Website",
      stageName: "Proposal Shared",
      priority: "MEDIUM",
      riskLevel: "LOW",
      expectedRevenue: 80000,
      monthlyRevenue: 700000,
      salonType: "Corporate Executive Salon",
      staff: 12,
      branches: 1,
      currentSoftware: "Excel Sheets",
      competitor: "None",
      painPoints: "Corporate employees walk in without booking, creating long wait times at lunch hours.",
      requirements: "Express queue management screen, QR-code self-check-in, corporate employee discounts.",
      expectedCloseDate: new Date("2026-11-19"),
      lastFollowup: new Date("2026-11-04T14:00:00Z"),
      nextFollowup: new Date("2026-11-08T11:00:00Z"),
      gst: "06PPPII1234J1Z7",
      pan: "PPPII1234J",
      status: "ACTIVE",
    },

    // 9. Negotiation
    {
      salon: "Kaya Skin Clinic - Juhu",
      owner: "Dr. Rohini Sen",
      mobile: "9820123417",
      email: "juhu@kayaclinic.com",
      address: "Gulmohar Road, Near Juhu Circle, Juhu",
      state: "Maharashtra",
      cityName: "Mumbai",
      sourceName: "Field Visit",
      stageName: "Negotiation",
      priority: "HIGH",
      riskLevel: "MEDIUM",
      expectedRevenue: 240000,
      monthlyRevenue: 2200000,
      salonType: "Medical Aesthetic Clinic & Salon",
      staff: 25,
      branches: 4,
      currentSoftware: "Zenoti",
      competitor: "Zenoti",
      painPoints: "Negotiating on multi-branch pricing and custom EMR prescription templates.",
      requirements: "Client clinical treatment notes, before/after photo vault, dermatologist schedule.",
      expectedCloseDate: new Date("2026-11-12"),
      lastFollowup: new Date("2026-11-05T19:00:00Z"),
      nextFollowup: new Date("2026-11-06T12:00:00Z"), // TODAY
      gst: "27QQQKK5678L1Z9",
      pan: "QQQKK5678L",
      status: "ACTIVE",
    },
    {
      salon: "Monsoon Salon & Spa - Connaught Place",
      owner: "Gaurav Malhotra",
      mobile: "9820123418",
      email: "cp@monsoonsalon.com",
      address: "Radial Road 4, Inner Circle, Connaught Place",
      state: "Delhi",
      cityName: "Delhi NCR",
      sourceName: "Cold Call",
      stageName: "Negotiation",
      priority: "HIGH",
      riskLevel: "LOW",
      expectedRevenue: 145000,
      monthlyRevenue: 1150000,
      salonType: "Premium Unisex Salon",
      staff: 18,
      branches: 2,
      currentSoftware: "Vagaro",
      competitor: "Vagaro",
      painPoints: "Owner asking for 10% discount on upfront 2-year payment and free hardware POS terminals.",
      requirements: "Dedicated account manager, 4 hours response SLA, hardware integration support.",
      expectedCloseDate: new Date("2026-11-13"),
      lastFollowup: new Date("2026-11-05T11:00:00Z"),
      nextFollowup: new Date("2026-11-07T14:30:00Z"),
      gst: "07RRRMM9012N1Z1",
      pan: "RRRMM9012N",
      status: "ACTIVE",
    },

    // 10. Verbal Confirmation
    {
      salon: "VLCC Wellness & Beauty - Aundh",
      owner: "Meera Kulkarni",
      mobile: "9820123419",
      email: "aundh@vlccwellness.com",
      address: "DP Road, Near Parihar Chowk, Aundh",
      state: "Maharashtra",
      cityName: "Pune",
      sourceName: "Website",
      stageName: "Verbal Confirmation",
      priority: "HIGH",
      riskLevel: "LOW",
      expectedRevenue: 120000,
      monthlyRevenue: 900000,
      salonType: "Wellness & Slimming Clinic",
      staff: 15,
      branches: 2,
      currentSoftware: "Excel Sheets",
      competitor: "None",
      painPoints: "Confirmed verbally on Premium Plan. Waiting for director to sign agreement on Friday.",
      requirements: "Client body measurement tracking, session countdown, package renewal notifications.",
      expectedCloseDate: new Date("2026-11-10"),
      lastFollowup: new Date("2026-11-05T16:30:00Z"),
      nextFollowup: new Date("2026-11-07T10:00:00Z"),
      gst: "27SSSOO3456P1Z3",
      pan: "SSSOO3456P",
      status: "ACTIVE",
    },
    {
      salon: "The Bombay Hair Co - Andheri West",
      owner: "Zainab Merchant",
      mobile: "9820123420",
      email: "andheri@bombayhairco.in",
      address: "Lokhandwala Complex, Main Market, Andheri West",
      state: "Maharashtra",
      cityName: "Mumbai",
      sourceName: "Referral",
      stageName: "Verbal Confirmation",
      priority: "HIGH",
      riskLevel: "LOW",
      expectedRevenue: 84000,
      monthlyRevenue: 720000,
      salonType: "Boutique Hair Styling",
      staff: 11,
      branches: 1,
      currentSoftware: "Pen & Paper",
      competitor: "Fresha",
      painPoints: "Agreed to proceed with Standard Plan. Agreement drafted and being reviewed by lawyer.",
      requirements: "Instagram appointment booking widget, stylist digital portfolio showcase.",
      expectedCloseDate: new Date("2026-11-11"),
      lastFollowup: new Date("2026-11-04T12:30:00Z"),
      nextFollowup: new Date("2026-11-06T18:00:00Z"), // TODAY
      gst: "27TTTQQ7890R1Z5",
      pan: "TTTQQ7890R",
      status: "ACTIVE",
    },

    // 11. Agreement Sent
    {
      salon: "Scissors Sound Salon - Banjara Hills",
      owner: "Venkat Raman",
      mobile: "9820123421",
      email: "banjara@scissorssound.in",
      address: "Road No 12, Opposite City Center Mall, Banjara Hills",
      state: "Telangana",
      cityName: "Hyderabad",
      sourceName: "WhatsApp Campaign",
      stageName: "Agreement Sent",
      priority: "HIGH",
      riskLevel: "LOW",
      expectedRevenue: 135000,
      monthlyRevenue: 1050000,
      salonType: "Premium Unisex Salon",
      staff: 17,
      branches: 2,
      currentSoftware: "Fresha",
      competitor: "Fresha",
      painPoints: "Agreement sent via DocuSign yesterday. Client promised to return signed copy today.",
      requirements: "Complete software deployment by next Monday, staff training for 15 members.",
      expectedCloseDate: new Date("2026-11-09"),
      lastFollowup: new Date("2026-11-05T14:00:00Z"),
      nextFollowup: new Date("2026-11-06T11:30:00Z"), // TODAY
      gst: "36UUUSS1234T1Z7",
      pan: "UUUSS1234T",
      status: "ACTIVE",
    },
    {
      salon: "Blush & Bloom Luxury Parlour - Sector 35",
      owner: "Jaspreet Kaur",
      mobile: "9820123422",
      email: "sec35@blushandbloom.in",
      address: "SCO 112, Inner Market, Sector 35-B",
      state: "Punjab",
      cityName: "Chandigarh",
      sourceName: "Website",
      stageName: "Agreement Sent",
      priority: "MEDIUM",
      riskLevel: "LOW",
      expectedRevenue: 60000,
      monthlyRevenue: 520000,
      salonType: "Luxury Bridal Lounge",
      staff: 9,
      branches: 1,
      currentSoftware: "Salonist",
      competitor: "Salonist",
      painPoints: "Agreement sent; owner asked for GST exemption invoice verification.",
      requirements: "Quick billing, automated SMS greetings, digital loyalty cards.",
      expectedCloseDate: new Date("2026-11-10"),
      lastFollowup: new Date("2026-11-04T10:30:00Z"),
      nextFollowup: new Date("2026-11-07T11:00:00Z"),
      gst: "03VVVUU5678V1Z9",
      pan: "VVVUU5678V",
      status: "ACTIVE",
    },

    // 12. Payment Pending
    {
      salon: "Urban Clik Hair Studio - Powai",
      owner: "Sachin Tendulkar",
      mobile: "9820123423",
      email: "powai@urbanclik.in",
      address: "Hiranandani Gardens, Galleria Shopping Mall, Powai",
      state: "Maharashtra",
      cityName: "Mumbai",
      sourceName: "Referral",
      stageName: "Payment Pending",
      priority: "HIGH",
      riskLevel: "LOW",
      expectedRevenue: 96000,
      monthlyRevenue: 880000,
      salonType: "High-Tech Salon",
      staff: 14,
      branches: 2,
      currentSoftware: "Excel Sheets",
      competitor: "None",
      painPoints: "Agreement signed! Bank NEFT transfer initiated from company account, pending clearance.",
      requirements: "Live database provisioning, hardware POS thermal printer setup.",
      expectedCloseDate: new Date("2026-11-08"),
      lastFollowup: new Date("2026-11-05T17:30:00Z"),
      nextFollowup: new Date("2026-11-06T10:30:00Z"), // TODAY
      gst: "27WWWVV9012W1Z1",
      pan: "WWWVV9012W",
      status: "ACTIVE",
    },
    {
      salon: "O2 Spa & Salon - Aerocity",
      owner: "Arjun Rampal",
      mobile: "9820123424",
      email: "aerocity@o2spasalon.com",
      address: "Worldmark 2, Asset 8, Aerocity Hospitality District",
      state: "Delhi",
      cityName: "Delhi NCR",
      sourceName: "Field Visit",
      stageName: "Payment Pending",
      priority: "HIGH",
      riskLevel: "LOW",
      expectedRevenue: 210000,
      monthlyRevenue: 1800000,
      salonType: "Airport Luxury Spa",
      staff: 28,
      branches: 3,
      currentSoftware: "Zenoti",
      competitor: "Zenoti",
      painPoints: "Signed 3-year contract. First year annual invoice sent, finance team releasing payment.",
      requirements: "Multi-currency checkout, airport staff discount codes, flight delayed fast-massage booking.",
      expectedCloseDate: new Date("2026-11-07"),
      lastFollowup: new Date("2026-11-05T12:30:00Z"),
      nextFollowup: new Date("2026-11-06T15:30:00Z"), // TODAY
      gst: "07XXXWW3456X1Z3",
      pan: "XXXWW3456X",
      status: "ACTIVE",
    },

    // 13. Won (Closed Deals - Key for Dashboard KPIs and Leaderboard!)
    {
      salon: "Head Turners Salon - MG Road",
      owner: "Kishore Kumar",
      mobile: "9820123425",
      email: "mgroad@headturners.in",
      address: "Prestige Meridian, MG Road",
      state: "Karnataka",
      cityName: "Bengaluru",
      sourceName: "Website",
      stageName: "Won",
      priority: "HIGH",
      riskLevel: "LOW",
      expectedRevenue: 120000,
      monthlyRevenue: 1000000,
      salonType: "Premium Hair & Grooming",
      staff: 16,
      branches: 2,
      currentSoftware: "Fresha",
      competitor: "Fresha",
      painPoints: "Successfully migrated 4,200 client profiles from Fresha. Onboarding complete.",
      requirements: "Complete setup with 3 tablets, WhatsApp integration active.",
      expectedCloseDate: new Date("2026-11-03"),
      lastFollowup: new Date("2026-11-03T10:00:00Z"),
      nextFollowup: new Date("2026-11-15T10:00:00Z"),
      gst: "29YYYXX7890Y1Z5",
      pan: "YYYXX7890Y",
      status: "ACTIVE",
    },
    {
      salon: "Mirrors Luxury Salons - Madhapur",
      owner: "Vijay Deverakonda",
      mobile: "9820123426",
      email: "madhapur@mirrorssalons.in",
      address: "Hitech City Main Road, Near Cyber Towers, Madhapur",
      state: "Telangana",
      cityName: "Hyderabad",
      sourceName: "Referral",
      stageName: "Won",
      priority: "HIGH",
      riskLevel: "LOW",
      expectedRevenue: 180000,
      monthlyRevenue: 1600000,
      salonType: "Celebrity Spa & Salon",
      staff: 24,
      branches: 3,
      currentSoftware: "Zenoti",
      competitor: "Zenoti",
      painPoints: "Replaced Zenoti across all 3 Hyderabad branches. Client thrilled with software speed.",
      requirements: "Multi-branch cloud sync, WhatsApp automated bills, customer app.",
      expectedCloseDate: new Date("2026-11-04"),
      lastFollowup: new Date("2026-11-04T11:00:00Z"),
      nextFollowup: new Date("2026-11-18T10:00:00Z"),
      gst: "36ZZZYY1234Z1Z7",
      pan: "ZZZYY1234Z",
      status: "ACTIVE",
    },
    {
      salon: "Play Salon - Phoenix Marketcity",
      owner: "Naveen Polishetty",
      mobile: "9820123427",
      email: "phoenix@playsalon.in",
      address: "Upper Ground Floor, Phoenix Marketcity, Whitefield",
      state: "Karnataka",
      cityName: "Bengaluru",
      sourceName: "Field Visit",
      stageName: "Won",
      priority: "HIGH",
      riskLevel: "LOW",
      expectedRevenue: 110000,
      monthlyRevenue: 920000,
      salonType: "Modern Unisex Salon",
      staff: 15,
      branches: 2,
      currentSoftware: "Excel Sheets",
      competitor: "None",
      painPoints: "Full software deployment finished. First week sales up by 18% via WhatsApp recalls.",
      requirements: "Loyalty program, automated marketing campaigns, barcode scanner billing.",
      expectedCloseDate: new Date("2026-11-05"),
      lastFollowup: new Date("2026-11-05T12:00:00Z"),
      nextFollowup: new Date("2026-11-20T10:00:00Z"),
      gst: "29AAAAB5678C1Z9",
      pan: "AAAAB5678C",
      status: "ACTIVE",
    },
    {
      salon: "Apple Hair & Beauty - Camp",
      owner: "Cyrus Poonawalla",
      mobile: "9820123428",
      email: "camp@applehairsalon.com",
      address: "MG Road, Opposite West End Cinema, Camp",
      state: "Maharashtra",
      cityName: "Pune",
      sourceName: "WhatsApp Campaign",
      stageName: "Won",
      priority: "MEDIUM",
      riskLevel: "LOW",
      expectedRevenue: 72000,
      monthlyRevenue: 580000,
      salonType: "Family Hair & Beauty Salon",
      staff: 10,
      branches: 1,
      currentSoftware: "Pen & Paper",
      competitor: "None",
      painPoints: "Successfully went live on Nov 2nd. Owner thrilled with 1-click WhatsApp bills.",
      requirements: "Single terminal billing, daily cash summary, simple staff attendance.",
      expectedCloseDate: new Date("2026-11-02"),
      lastFollowup: new Date("2026-11-02T16:00:00Z"),
      nextFollowup: new Date("2026-11-16T10:00:00Z"),
      gst: "27BBBCD9012D1Z1",
      pan: "BBBCD9012D",
      status: "ACTIVE",
    },

    // 14. Lost (With explicit lost reasons)
    {
      salon: "Reflexions Unisex Salon - Sector 22",
      owner: "Kuldeep Sandhu",
      mobile: "9820123429",
      email: "sec22@reflexionssalon.in",
      address: "SCF 28, Sector 22-D Market",
      state: "Punjab",
      cityName: "Chandigarh",
      sourceName: "Cold Call",
      stageName: "Lost",
      lostReasonName: "Price too high",
      priority: "LOW",
      riskLevel: "HIGH",
      expectedRevenue: 45000,
      monthlyRevenue: 320000,
      salonType: "Budget Salon",
      staff: 6,
      branches: 1,
      currentSoftware: "Pen & Paper",
      competitor: "None",
      painPoints: "Could not afford annual subscription fee; preferred staying on paper diary.",
      requirements: "Sub-₹1000/month pricing plan.",
      expectedCloseDate: new Date("2026-10-25"),
      lastFollowup: new Date("2026-10-25T14:00:00Z"),
      nextFollowup: null,
      gst: "03CCCDE3456E1Z3",
      pan: "CCCDE3456E",
      status: "ACTIVE",
    },
    {
      salon: "Glam Studios - Noida Sector 62",
      owner: "Siddharth Gupta",
      mobile: "9820123430",
      email: "sec62@glamstudios.in",
      address: "Stellar IT Park, Sector 62",
      state: "Uttar Pradesh",
      cityName: "Delhi NCR",
      sourceName: "Website",
      stageName: "Lost",
      lostReasonName: "Chose competitor",
      priority: "MEDIUM",
      riskLevel: "HIGH",
      expectedRevenue: 85000,
      monthlyRevenue: 700000,
      salonType: "Franchise Unisex Salon",
      staff: 12,
      branches: 2,
      currentSoftware: "Zenoti",
      competitor: "Zenoti",
      painPoints: "Corporate franchisor mandated company-wide contract renewal with Zenoti.",
      requirements: "Franchise headquarter approval.",
      expectedCloseDate: new Date("2026-10-28"),
      lastFollowup: new Date("2026-10-28T16:00:00Z"),
      nextFollowup: null,
      gst: "09DDDEF7890F1Z5",
      pan: "DDDEF7890F",
      status: "ACTIVE",
    },
    {
      salon: "Lavish Look Salon - Viman Nagar",
      owner: "Shalini Patil",
      mobile: "9820123431",
      email: "vimannagar@lavishlook.in",
      address: "Clover Park, Viman Nagar",
      state: "Maharashtra",
      cityName: "Pune",
      sourceName: "Referral",
      stageName: "Lost",
      lostReasonName: "Budget freeze",
      priority: "LOW",
      riskLevel: "HIGH",
      expectedRevenue: 50000,
      monthlyRevenue: 420000,
      salonType: "Neighborhood Salon",
      staff: 8,
      branches: 1,
      currentSoftware: "Excel Sheets",
      competitor: "None",
      painPoints: "Renovating salon premises this quarter, froze all software and marketing expenses.",
      requirements: "Revisit in Q2 2027.",
      expectedCloseDate: new Date("2026-10-30"),
      lastFollowup: new Date("2026-10-30T11:00:00Z"),
      nextFollowup: null,
      gst: "27EEEFG1234G1Z7",
      pan: "EEEFG1234G",
      status: "ACTIVE",
    },

    // 15. Hold
    {
      salon: "Silhouette Hair Studio - Bandra",
      owner: "Sunil Gavaskar",
      mobile: "9820123432",
      email: "bandra@silhouettehair.in",
      address: "Turner Road, Near Tava Restaurant, Bandra West",
      state: "Maharashtra",
      cityName: "Mumbai",
      sourceName: "Field Visit",
      stageName: "Hold",
      priority: "LOW",
      riskLevel: "MEDIUM",
      expectedRevenue: 65000,
      monthlyRevenue: 550000,
      salonType: "Hair Studio",
      staff: 9,
      branches: 1,
      currentSoftware: "Fresha",
      competitor: "Fresha",
      painPoints: "Owner traveling abroad for daughter wedding until mid-December. Reconnecting later.",
      requirements: "Cloud sync on iPad.",
      expectedCloseDate: new Date("2026-12-15"),
      lastFollowup: new Date("2026-11-01T10:00:00Z"),
      nextFollowup: new Date("2026-12-10T11:00:00Z"),
      gst: "27FFFGH5678H1Z9",
      pan: "FFFGH5678H",
      status: "ACTIVE",
    },
    {
      salon: "Radiance Wellness Clinic - Begumpet",
      owner: "Sunita Rao",
      mobile: "9820123433",
      email: "begumpet@radiancewellness.in",
      address: "Prakash Nagar, Main Road, Begumpet",
      state: "Telangana",
      cityName: "Hyderabad",
      sourceName: "WhatsApp Campaign",
      stageName: "Hold",
      priority: "MEDIUM",
      riskLevel: "MEDIUM",
      expectedRevenue: 55000,
      monthlyRevenue: 480000,
      salonType: "Skin & Wellness Clinic",
      staff: 7,
      branches: 1,
      currentSoftware: "Pen & Paper",
      competitor: "None",
      painPoints: "Partners dispute on software purchase; kept on hold until annual partnership meeting.",
      requirements: "Multi-partner financial reports.",
      expectedCloseDate: new Date("2026-12-20"),
      lastFollowup: new Date("2026-11-02T15:00:00Z"),
      nextFollowup: new Date("2026-12-05T14:00:00Z"),
      gst: "36GGGHJ9012I1Z1",
      pan: "GGGHJ9012I",
      status: "ACTIVE",
    },

    // Archived Leads (To test archived filter in frontend)
    {
      salon: "Old Vintage Barber Shop",
      owner: "Om Prakash",
      mobile: "9820123434",
      email: "oldvintage@barbershop.in",
      address: "Chandni Chowk, Old Delhi",
      state: "Delhi",
      cityName: "Delhi NCR",
      sourceName: "Cold Call",
      stageName: "Contacted",
      priority: "LOW",
      riskLevel: "HIGH",
      expectedRevenue: 30000,
      monthlyRevenue: 200000,
      salonType: "Traditional Barber",
      staff: 4,
      branches: 1,
      currentSoftware: "None (Manual)",
      competitor: "None",
      painPoints: "Old premises closed down.",
      requirements: "None",
      expectedCloseDate: new Date("2026-09-15"),
      lastFollowup: new Date("2026-09-15T10:00:00Z"),
      nextFollowup: null,
      gst: "07HHHIJ3456J1Z3",
      pan: "HHHIJ3456J",
      status: "ARCHIVED",
    },
    {
      salon: "Classic Nails & Spa (Relocating)",
      owner: "Reena Joseph",
      mobile: "9820123435",
      email: "classicnails@spa.in",
      address: "Kalyan Nagar, Near Ring Road",
      state: "Karnataka",
      cityName: "Bengaluru",
      sourceName: "Website",
      stageName: "Qualified",
      priority: "LOW",
      riskLevel: "MEDIUM",
      expectedRevenue: 40000,
      monthlyRevenue: 300000,
      salonType: "Nail Lounge",
      staff: 5,
      branches: 1,
      currentSoftware: "Excel Sheets",
      competitor: "None",
      painPoints: "Relocating to another city.",
      requirements: "None",
      expectedCloseDate: new Date("2026-09-20"),
      lastFollowup: new Date("2026-09-20T11:00:00Z"),
      nextFollowup: null,
      gst: "29IIIJK7890K1Z5",
      pan: "IIIJK7890K",
      status: "ARCHIVED",
    },
  ];

  console.log(`Inserting ${leadsConfig.length} rich salon leads...`);
  const createdLeads = [];

  for (let i = 0; i < leadsConfig.length; i++) {
    const cfg = leadsConfig[i];
    const city = getMaster("cities", cfg.cityName);
    const source = getMaster("sources", cfg.sourceName);
    const stage = getMaster("stages", cfg.stageName);
    const lostReason = cfg.lostReasonName ? getMaster("lost-reasons", cfg.lostReasonName) : null;
    const rep = salesReps[i % salesReps.length];

    const prob = stageProbability[cfg.stageName] ?? 10;
    let score = Math.round(prob * 0.6);
    score += { HIGH: 15, MEDIUM: 8, LOW: 0 }[cfg.priority] ?? 0;
    if (cfg.expectedRevenue >= 100000) score += 10;
    else if (cfg.expectedRevenue > 0) score += 5;
    score += 10; // profile completeness bonus
    score = Math.min(100, Math.max(0, score));

    // Created dates: distributed over past 2-3 months so funnel/forecast charts look great!
    const daysAgo = Math.floor(Math.random() * 45) + 5;
    const createdAt = new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000);

    const lead = await prisma.lead.create({
      data: {
        salon: cfg.salon,
        owner: cfg.owner,
        mobile: cfg.mobile,
        email: cfg.email,
        address: cfg.address,
        state: cfg.state,
        cityId: city?.id,
        sourceId: source?.id,
        execId: rep?.id,
        stageId: stage.id,
        lostReasonId: lostReason?.id || null,
        score,
        probability: prob,
        expectedRevenue: cfg.expectedRevenue,
        priority: cfg.priority,
        status: cfg.status,
        lastFollowup: cfg.lastFollowup,
        nextFollowup: cfg.nextFollowup,
        gst: cfg.gst,
        pan: cfg.pan,
        salonType: cfg.salonType,
        staff: cfg.staff,
        branches: cfg.branches,
        currentSoftware: cfg.currentSoftware,
        monthlyRevenue: cfg.monthlyRevenue,
        competitor: cfg.competitor,
        painPoints: cfg.painPoints,
        requirements: cfg.requirements,
        riskLevel: cfg.riskLevel,
        expectedCloseDate: cfg.expectedCloseDate,
        createdAt,
        updatedAt: now,
      },
    });

    createdLeads.push({ ...lead, stageLabel: cfg.stageName, rep });
  }

  console.log(`Successfully created ${createdLeads.length} leads.`);

  // 6. Seed LeadChecklists
  console.log("Seeding lead checklists...");
  for (const lead of createdLeads) {
    const isWon = lead.stageLabel === "Won";
    const isAdvanced = ["Payment Pending", "Agreement Sent", "Verbal Confirmation", "Negotiation", "Proposal Shared"].includes(lead.stageLabel);
    const isMid = ["Demo Completed", "Demo Scheduled", "Meeting Completed", "Meeting Scheduled", "Qualified"].includes(lead.stageLabel);

    await prisma.leadChecklist.create({
      data: {
        leadId: lead.id,
        gst: isWon || isAdvanced,
        pan: isWon || isAdvanced,
        agreement: isWon || lead.stageLabel === "Payment Pending" || lead.stageLabel === "Agreement Sent",
        payment: isWon,
        documents: isWon || isAdvanced,
        menu: isWon || isAdvanced || isMid,
        staff: isWon || isAdvanced,
        brandAssets: isWon || isAdvanced || isMid,
        googleBusinessProfile: isWon || isAdvanced,
      },
    });
  }

  // 7. Seed LeadTimelines (Sequential stage transitions + activities)
  console.log("Seeding lead timelines with progressive stage changes...");
  const stageOrder = [
    "New Lead",
    "Contacted",
    "Qualified",
    "Meeting Scheduled",
    "Meeting Completed",
    "Demo Scheduled",
    "Demo Completed",
    "Proposal Shared",
    "Negotiation",
    "Verbal Confirmation",
    "Agreement Sent",
    "Payment Pending",
    "Won",
  ];

  for (const lead of createdLeads) {
    const leadCreated = new Date(lead.createdAt);

    // Initial creation timeline entry
    await prisma.leadTimeline.create({
      data: {
        leadId: lead.id,
        type: "note",
        text: `Lead created from ${lead.sourceId ? "campaign" : "inquiry"}. Assigned to ${lead.rep?.name || "Founder"}.`,
        sub: `Owner: ${lead.owner} (${lead.mobile})`,
        createdById: lead.rep?.id,
        createdAt: leadCreated,
      },
    });

    // Discovery call entry
    await prisma.leadTimeline.create({
      data: {
        leadId: lead.id,
        type: "call",
        text: `Introductory call completed with ${lead.owner}.`,
        sub: `Discussed current setup (${lead.currentSoftware}) and ${lead.branches} branch expansion plan.`,
        createdById: lead.rep?.id,
        createdAt: new Date(leadCreated.getTime() + 1 * 3600 * 1000),
      },
    });

    // Progressive stage moves
    const currentTargetIndex = stageOrder.indexOf(lead.stageLabel);

    if (currentTargetIndex > 0) {
      for (let s = 1; s <= currentTargetIndex; s++) {
        const fromStage = stageOrder[s - 1];
        const toStage = stageOrder[s];

        // Spread timestamps evenly from lead creation up to Nov 2026
        const stepHours = (s * 36);
        const stageTime = new Date(leadCreated.getTime() + stepHours * 3600 * 1000);
        // Ensure won / final stage change date falls inside November 2026 for leaderboard / KPIs!
        const finalTime = (s === currentTargetIndex && lead.stageLabel === "Won")
          ? new Date("2026-11-03T10:00:00Z")
          : (stageTime > now ? now : stageTime);

        await prisma.leadTimeline.create({
          data: {
            leadId: lead.id,
            type: "stage_change",
            text: `Stage changed from ${fromStage} to ${toStage}`,
            sub: `Updated by ${lead.rep?.name || "System"}`,
            createdById: lead.rep?.id,
            createdAt: finalTime,
          },
        });
      }
    } else if (lead.stageLabel === "Lost") {
      // Special stage move for lost
      await prisma.leadTimeline.create({
        data: {
          leadId: lead.id,
          type: "stage_change",
          text: "Stage changed from Negotiation to Lost",
          sub: "Client cited budget freeze / price reasons",
          createdById: lead.rep?.id,
          createdAt: new Date("2026-10-30T10:00:00Z"),
        },
      });
    }

    // Additional realistic interaction entry
    await prisma.leadTimeline.create({
      data: {
        leadId: lead.id,
        type: "whatsapp",
        text: "Sent detailed product PDF catalog and pricing deck via WhatsApp.",
        sub: "Delivered & read receipt confirmed.",
        createdById: lead.rep?.id,
        createdAt: new Date(now.getTime() - 2 * 24 * 3600 * 1000),
      },
    });
  }

  // 8. Seed LeadNotes
  console.log("Seeding lead notes...");
  const notesData = [
    "Owner Priya is very focused on cutting down customer appointment no-shows. Wants automated 2-hour WhatsApp reminders enabled from day one.",
    "Hardware requirement: 2 POS thermal printers and 2 iPad stands required for Indiranagar reception desks.",
    "Owner agreed that manual commission calculations are creating friction among senior hair stylists. Demanded our dynamic split-commission module.",
    "Client requested white-label web booking link to embed into their Instagram profile bio.",
    "Discussed competitor migration from Zenoti. Assured full database transfer of 4,000+ past client visits and history.",
    "Owner wants customized bridal makeup packages with split milestone advance billing.",
    "Negotiated 10% annual prepayment discount. Approved by Sales Head Vikram Malhotra.",
    "Client prefers WhatsApp communication during salon operational hours (11 AM - 8 PM).",
    "Staff training scheduled for next Tuesday morning before salon opening hours.",
    "Requested sample GST invoice format with state HSN/SAC codes for their CA to review.",
  ];

  for (let i = 0; i < Math.min(20, createdLeads.length); i++) {
    const lead = createdLeads[i];
    await prisma.leadNote.create({
      data: {
        leadId: lead.id,
        text: notesData[i % notesData.length],
        authorId: lead.rep?.id || founderUser.id,
        createdAt: new Date(now.getTime() - (i + 1) * 24 * 3600 * 1000),
      },
    });
  }

  // 9. Seed Attachments
  console.log("Seeding attachments...");
  const attachmentFiles = [
    { name: "Salon_Service_Rate_Card_2026.pdf", type: "FILE", size: 245100, url: "files/service_rate_card.pdf" },
    { name: "Indiranagar_Floor_Plan_Layout.pdf", type: "FILE", size: 1048576, url: "files/floor_plan.pdf" },
    { name: "Owner_Requirement_Briefing.mp3", type: "VOICE_NOTE", size: 524288, url: "audio/owner_memo.mp3" },
    { name: "GST_Registration_Certificate.pdf", type: "FILE", size: 185000, url: "files/gst_cert.pdf" },
    { name: "Salon_Storefront_Signage.png", type: "FILE", size: 890000, url: "images/storefront.png" },
    { name: "Stylist_Commission_Discussion_Memo.mp3", type: "VOICE_NOTE", size: 610000, url: "audio/commission_memo.mp3" },
    { name: "Existing_Software_Export_Sample.xlsx", type: "FILE", size: 312000, url: "files/export_sample.xlsx" },
  ];

  for (let i = 0; i < Math.min(14, createdLeads.length); i++) {
    const lead = createdLeads[i];
    const att = attachmentFiles[i % attachmentFiles.length];
    await prisma.attachment.create({
      data: {
        leadId: lead.id,
        type: att.type,
        name: att.name,
        url: `leads/${lead.id}/${att.url}`,
        size: att.size,
        uploadedById: lead.rep?.id || founderUser.id,
        createdAt: new Date(now.getTime() - (i * 2) * 24 * 3600 * 1000),
      },
    });
  }

  // 10. Seed Meetings
  console.log("Seeding meetings across dates (today, upcoming, completed, no-show)...");
  const meetingList = [
    // Today Nov 06, 2026
    {
      leadIdx: 0,
      date: new Date("2026-11-06T00:00:00.000Z"),
      time: "11:00",
      type: "GOOGLE_MEET",
      linkOrLocation: "https://meet.google.com/zipp-demo-meet",
      notes: "Product walkthrough of multi-branch billing and WhatsApp reminder module.",
      status: "SCHEDULED",
      outcome: null,
    },
    {
      leadIdx: 1,
      date: new Date("2026-11-06T00:00:00.000Z"),
      time: "14:30",
      type: "OFFLINE_VISIT",
      linkOrLocation: "100 Feet Road, Indiranagar, Bengaluru",
      notes: "In-person visit to verify reception POS counter hardware requirements.",
      status: "SCHEDULED",
      outcome: null,
    },
    {
      leadIdx: 4,
      date: new Date("2026-11-06T00:00:00.000Z"),
      time: "16:00",
      type: "ZOOM",
      linkOrLocation: "https://zoom.us/j/9876543210",
      notes: "Commercial negotiation call with salon partners.",
      status: "SCHEDULED",
      outcome: null,
    },
    {
      leadIdx: 6,
      date: new Date("2026-11-06T00:00:00.000Z"),
      time: "17:30",
      type: "OFFLINE_VISIT",
      linkOrLocation: "Greater Kailash 1, M Block Market, New Delhi",
      notes: "Review bridal advance payment tracking demo.",
      status: "SCHEDULED",
      outcome: null,
    },

    // Past completed meetings (in Nov 2026 - counts toward completed meetings in leaderboard!)
    {
      leadIdx: 8,
      date: new Date("2026-11-03T00:00:00.000Z"),
      time: "11:30",
      type: "OFFLINE_VISIT",
      linkOrLocation: "Colaba Causeway, Mumbai",
      notes: "Detailed consultation on luxury POS branding.",
      status: "COMPLETED",
      outcome: "Owner loved the fast checkout workflow. Agreed to review Standard plan proposal.",
    },
    {
      leadIdx: 9,
      date: new Date("2026-11-04T00:00:00.000Z"),
      time: "15:00",
      type: "GOOGLE_MEET",
      linkOrLocation: "https://meet.google.com/abc-gt-demo",
      notes: "Demonstrate staff split commission ledger.",
      status: "COMPLETED",
      outcome: "Demo completed successfully. Client requested revised quote for 2 branches.",
    },
    {
      leadIdx: 12,
      date: new Date("2026-11-04T00:00:00.000Z"),
      time: "14:00",
      type: "ZOOM",
      linkOrLocation: "https://zoom.us/j/1234567890",
      notes: "Koramangala branch manager software trial review.",
      status: "COMPLETED",
      outcome: "Client confirmed readiness to switch from Zenoti. Moving to proposal stage.",
    },
    {
      leadIdx: 13,
      date: new Date("2026-11-05T00:00:00.000Z"),
      time: "16:30",
      type: "OFFLINE_VISIT",
      linkOrLocation: "Khar West, Off Linking Road, Mumbai",
      notes: "Nail art POS custom addons demonstration.",
      status: "COMPLETED",
      outcome: "Demonstrated custom modifiers and inventory tracking. Client agreed to proceed.",
    },
    {
      leadIdx: 24, // Won lead
      date: new Date("2026-11-02T00:00:00.000Z"),
      time: "10:30",
      type: "GOOGLE_MEET",
      linkOrLocation: "https://meet.google.com/head-turners-call",
      notes: "Final signoff and contract review meeting.",
      status: "COMPLETED",
      outcome: "Deal closed successfully! Onboarding initiated.",
    },

    // Upcoming meetings
    {
      leadIdx: 14,
      date: new Date("2026-11-07T00:00:00.000Z"),
      time: "11:00",
      type: "GOOGLE_MEET",
      linkOrLocation: "https://meet.google.com/femina-flaunt",
      notes: "Walkthrough of proposal terms and Razorpay POS terminal options.",
      status: "SCHEDULED",
      outcome: null,
    },
    {
      leadIdx: 16,
      date: new Date("2026-11-08T00:00:00.000Z"),
      time: "14:00",
      type: "OFFLINE_VISIT",
      linkOrLocation: "Gulmohar Road, Juhu, Mumbai",
      notes: "Presentation to clinical medical directors.",
      status: "SCHEDULED",
      outcome: null,
    },
    {
      leadIdx: 18,
      date: new Date("2026-11-09T00:00:00.000Z"),
      time: "15:30",
      type: "ZOOM",
      linkOrLocation: "https://zoom.us/j/4455667788",
      notes: "Final review of VLCC Aundh branch onboarding timeline.",
      status: "SCHEDULED",
      outcome: null,
    },

    // No Show / Cancelled
    {
      leadIdx: 3,
      date: new Date("2026-11-05T00:00:00.000Z"),
      time: "12:00",
      type: "GOOGLE_MEET",
      linkOrLocation: "https://meet.google.com/looks-pune",
      notes: "Product review call with owner.",
      status: "NO_SHOW",
      outcome: "Owner was held up in an emergency staff meeting. Rescheduled.",
    },
    {
      leadIdx: 7,
      date: new Date("2026-11-04T00:00:00.000Z"),
      time: "17:00",
      type: "OFFLINE_VISIT",
      linkOrLocation: "Sector 17, Chandigarh",
      notes: "Inventory walk-in audit.",
      status: "CANCELLED",
      outcome: "Cancelled due to salon weekly holiday.",
    },
  ];

  for (const m of meetingList) {
    const lead = createdLeads[m.leadIdx % createdLeads.length];
    await prisma.meeting.create({
      data: {
        leadId: lead.id,
        execId: lead.rep?.id || founderUser.id,
        date: m.date,
        time: m.time,
        type: m.type,
        linkOrLocation: m.linkOrLocation,
        notes: m.notes,
        status: m.status,
        outcome: m.outcome,
        createdAt: new Date(now.getTime() - 2 * 24 * 3600 * 1000),
      },
    });
  }

  // 11. Seed Tasks
  console.log("Seeding tasks (overdue, today, this week, completed)...");
  const taskList = [
    // Overdue tasks (dueDate in past, status != DONE)
    {
      title: "Follow up on GST certificate and PAN copy for agreement",
      priority: "HIGH",
      status: "IN_PROGRESS",
      dueDate: new Date("2026-11-04T12:00:00Z"), // OVERDUE
      leadIdx: 3,
      completedAt: null,
    },
    {
      title: "Call Indiranagar branch manager regarding weekend POS readiness",
      priority: "MEDIUM",
      status: "TODO",
      dueDate: new Date("2026-11-05T10:00:00Z"), // OVERDUE
      leadIdx: 1,
      completedAt: null,
    },
    {
      title: "Send customized quotation with 10% annual prepay discount",
      priority: "HIGH",
      status: "TODO",
      dueDate: new Date("2026-11-03T18:00:00Z"), // OVERDUE
      leadIdx: 9,
      completedAt: null,
    },

    // Tasks Due TODAY (Nov 06, 2026)
    {
      title: "Conduct live product demo with Priya Sharma (Envi Salon)",
      priority: "HIGH",
      status: "TODO",
      dueDate: new Date("2026-11-06T11:00:00Z"), // TODAY
      leadIdx: 0,
      completedAt: null,
    },
    {
      title: "Call Dr. Rohini Sen to finalize Juhu clinic contract terms",
      priority: "HIGH",
      status: "IN_PROGRESS",
      dueDate: new Date("2026-11-06T15:00:00Z"), // TODAY
      leadIdx: 16,
      completedAt: null,
    },
    {
      title: "Confirm NEFT payment receipt with finance team for Urban Clik",
      priority: "HIGH",
      status: "IN_PROGRESS",
      dueDate: new Date("2026-11-06T16:30:00Z"), // TODAY
      leadIdx: 22,
      completedAt: null,
    },
    {
      title: "Deliver DocuSign agreement to Scissors Sound Salon owner",
      priority: "MEDIUM",
      status: "TODO",
      dueDate: new Date("2026-11-06T17:00:00Z"), // TODAY
      leadIdx: 20,
      completedAt: null,
    },

    // Tasks Due This Week
    {
      title: "Schedule on-site hardware installation for Lower Parel branch",
      priority: "HIGH",
      status: "TODO",
      dueDate: new Date("2026-11-08T11:00:00Z"),
      leadIdx: 0,
      completedAt: null,
    },
    {
      title: "Prepare multi-branch inventory migration spreadsheet for YLG Salon",
      priority: "MEDIUM",
      status: "TODO",
      dueDate: new Date("2026-11-09T14:00:00Z"),
      leadIdx: 12,
      completedAt: null,
    },
    {
      title: "Send WhatsApp video walkthrough of mobile appointment booking",
      priority: "LOW",
      status: "TODO",
      dueDate: new Date("2026-11-10T12:00:00Z"),
      leadIdx: 5,
      completedAt: null,
    },
    {
      title: "Verify Razorpay Smart POS terminal dispatch with logistics",
      priority: "MEDIUM",
      status: "IN_PROGRESS",
      dueDate: new Date("2026-11-11T16:00:00Z"),
      leadIdx: 14,
      completedAt: null,
    },

    // Completed Tasks
    {
      title: "Import 4,200 past client profiles into Head Turners database",
      priority: "HIGH",
      status: "DONE",
      dueDate: new Date("2026-11-03T18:00:00Z"),
      leadIdx: 24,
      completedAt: new Date("2026-11-03T17:30:00Z"),
    },
    {
      title: "Configure WhatsApp business template approval with Meta API",
      priority: "MEDIUM",
      status: "DONE",
      dueDate: new Date("2026-11-04T12:00:00Z"),
      leadIdx: 25,
      completedAt: new Date("2026-11-04T11:45:00Z"),
    },
    {
      title: "Conduct staff billing POS training for 8 stylists at Apple Salon",
      priority: "HIGH",
      status: "DONE",
      dueDate: new Date("2026-11-02T16:00:00Z"),
      leadIdx: 27,
      completedAt: new Date("2026-11-02T15:50:00Z"),
    },
    {
      title: "Generate and email official invoice for Mirrors Salons annual subscription",
      priority: "HIGH",
      status: "DONE",
      dueDate: new Date("2026-11-04T14:00:00Z"),
      leadIdx: 25,
      completedAt: new Date("2026-11-04T13:20:00Z"),
    },
  ];

  for (let i = 0; i < taskList.length; i++) {
    const t = taskList[i];
    const lead = createdLeads[t.leadIdx % createdLeads.length];
    const rep = salesReps[i % salesReps.length];

    await prisma.task.create({
      data: {
        title: t.title,
        priority: t.priority,
        status: t.status,
        dueDate: t.dueDate,
        completedAt: t.completedAt,
        leadId: lead?.id,
        assigneeId: rep?.id || founderUser.id,
        createdAt: new Date(now.getTime() - 4 * 24 * 3600 * 1000),
      },
    });
  }

  // 12. Seed Proposals
  console.log("Seeding proposals (Draft, Sent, Viewed, Negotiation, Signed)...");
  const basicPlan = getMaster("plans", "Basic");
  const standardPlan = getMaster("plans", "Standard");
  const premiumPlan = getMaster("plans", "Premium");

  const proposalList = [
    // Signed Proposals in Nov 2026 (Feeds into revenue, leaderboard, founder dashboard!)
    {
      leadIdx: 24, // Head Turners MG Road (Won)
      planId: premiumPlan.id,
      amount: 120000,
      discount: 10000,
      terms: "12-month Enterprise Plan upfront. Includes 3 tablet setups, WhatsApp API, free data migration.",
      status: "SIGNED",
      sentAt: new Date("2026-10-28T10:00:00Z"),
      viewedAt: new Date("2026-10-28T14:30:00Z"),
      signedAt: new Date("2026-11-03T11:00:00Z"),
      signerName: "Kishore Kumar",
      pdfUrl: "proposals/head-turners/proposal.pdf",
      signatureUrl: "signatures/head-turners/sig.png",
      validTill: new Date("2026-11-28"),
    },
    {
      leadIdx: 25, // Mirrors Luxury Salons (Won)
      planId: premiumPlan.id,
      amount: 180000,
      discount: 15000,
      terms: "3-Branch Multi-Location Suite. Unlimited staff logins, priority 24/7 dedicated account manager.",
      status: "SIGNED",
      sentAt: new Date("2026-10-29T11:00:00Z"),
      viewedAt: new Date("2026-10-29T16:00:00Z"),
      signedAt: new Date("2026-11-04T12:30:00Z"),
      signerName: "Vijay Deverakonda",
      pdfUrl: "proposals/mirrors/proposal.pdf",
      signatureUrl: "signatures/mirrors/sig.png",
      validTill: new Date("2026-11-30"),
    },
    {
      leadIdx: 26, // Play Salon Phoenix (Won)
      planId: standardPlan.id,
      amount: 110000,
      discount: 8000,
      terms: "Annual Standard Subscription for 2 branches. Includes inventory barcode scanners.",
      status: "SIGNED",
      sentAt: new Date("2026-10-30T10:00:00Z"),
      viewedAt: new Date("2026-10-30T15:00:00Z"),
      signedAt: new Date("2026-11-05T14:00:00Z"),
      signerName: "Naveen Polishetty",
      pdfUrl: "proposals/play-salon/proposal.pdf",
      signatureUrl: "signatures/play-salon/sig.png",
      validTill: new Date("2026-11-30"),
    },
    {
      leadIdx: 27, // Apple Hair & Beauty (Won)
      planId: standardPlan.id,
      amount: 72000,
      discount: 5000,
      terms: "Standard Single Branch Annual Plan. Free remote onboarding and training included.",
      status: "SIGNED",
      sentAt: new Date("2026-10-27T10:00:00Z"),
      viewedAt: new Date("2026-10-27T12:00:00Z"),
      signedAt: new Date("2026-11-02T16:00:00Z"),
      signerName: "Cyrus Poonawalla",
      pdfUrl: "proposals/apple-salon/proposal.pdf",
      signatureUrl: "signatures/apple-salon/sig.png",
      validTill: new Date("2026-11-27"),
    },

    // In Negotiation Proposals
    {
      leadIdx: 16, // Kaya Skin Clinic
      planId: premiumPlan.id,
      amount: 240000,
      discount: 20000,
      terms: "4-Branch Healthcare & Aesthetic Clinic Suite with custom medical treatment consent notes.",
      status: "NEGOTIATION",
      sentAt: new Date("2026-11-02T10:00:00Z"),
      viewedAt: new Date("2026-11-02T14:00:00Z"),
      signedAt: null,
      signerName: null,
      pdfUrl: "proposals/kaya/proposal.pdf",
      signatureUrl: null,
      validTill: new Date("2026-12-02"),
    },
    {
      leadIdx: 17, // Monsoon Salon CP
      planId: standardPlan.id,
      amount: 145000,
      discount: 12000,
      terms: "Standard 2-Branch Annual Package. Client reviewing revised commercial terms.",
      status: "NEGOTIATION",
      sentAt: new Date("2026-11-03T11:00:00Z"),
      viewedAt: new Date("2026-11-03T16:30:00Z"),
      signedAt: null,
      signerName: null,
      pdfUrl: "proposals/monsoon/proposal.pdf",
      signatureUrl: null,
      validTill: new Date("2026-12-03"),
    },

    // Viewed Proposals
    {
      leadIdx: 14, // Femina Flaunt Vasant Vihar
      planId: standardPlan.id,
      amount: 130000,
      discount: 10000,
      terms: "Standard 2-Branch Package with Razorpay POS integration.",
      status: "VIEWED",
      sentAt: new Date("2026-11-04T10:00:00Z"),
      viewedAt: new Date("2026-11-04T18:00:00Z"),
      signedAt: null,
      signerName: null,
      pdfUrl: "proposals/femina/proposal.pdf",
      signatureUrl: null,
      validTill: new Date("2026-12-04"),
    },
    {
      leadIdx: 15, // Cut & Style Cyber City
      planId: basicPlan.id,
      amount: 80000,
      discount: 5000,
      terms: "Basic Plan for single branch with express queue management.",
      status: "VIEWED",
      sentAt: new Date("2026-11-05T09:30:00Z"),
      viewedAt: new Date("2026-11-05T14:15:00Z"),
      signedAt: null,
      signerName: null,
      pdfUrl: "proposals/cut-style/proposal.pdf",
      signatureUrl: null,
      validTill: new Date("2026-12-05"),
    },

    // Sent Proposals
    {
      leadIdx: 12, // YLG Salon Koramangala
      planId: premiumPlan.id,
      amount: 175000,
      discount: 15000,
      terms: "Multi-branch catalogue sync with central inventory.",
      status: "SENT",
      sentAt: new Date("2026-11-05T16:00:00Z"),
      viewedAt: null,
      signedAt: null,
      signerName: null,
      pdfUrl: "proposals/ylg/proposal.pdf",
      signatureUrl: null,
      validTill: new Date("2026-12-05"),
    },
    {
      leadIdx: 13, // Juice Salon Khar
      planId: standardPlan.id,
      amount: 95000,
      discount: 7000,
      terms: "Custom nail art modifiers and SMS alerts.",
      status: "SENT",
      sentAt: new Date("2026-11-06T10:00:00Z"),
      viewedAt: null,
      signedAt: null,
      signerName: null,
      pdfUrl: "proposals/juice/proposal.pdf",
      signatureUrl: null,
      validTill: new Date("2026-12-06"),
    },

    // Draft Proposals
    {
      leadIdx: 0, // Envi Salon Lower Parel
      planId: standardPlan.id,
      amount: 120000,
      discount: 10000,
      terms: "Draft proposal with 2 iPad license seats.",
      status: "DRAFT",
      sentAt: null,
      viewedAt: null,
      signedAt: null,
      signerName: null,
      pdfUrl: null,
      signatureUrl: null,
      validTill: new Date("2026-12-15"),
    },
    {
      leadIdx: 4, // Bounce Hair Jubilee Hills
      planId: premiumPlan.id,
      amount: 140000,
      discount: 10000,
      terms: "Draft proposal with custom branded booking portal.",
      status: "DRAFT",
      sentAt: null,
      viewedAt: null,
      signedAt: null,
      signerName: null,
      pdfUrl: null,
      signatureUrl: null,
      validTill: new Date("2026-12-15"),
    },
  ];

  for (let i = 0; i < proposalList.length; i++) {
    const p = proposalList[i];
    const lead = createdLeads[p.leadIdx % createdLeads.length];
    const rep = salesReps[i % salesReps.length];

    await prisma.proposal.create({
      data: {
        leadId: lead.id,
        planId: p.planId,
        amount: p.amount,
        discount: p.discount,
        terms: p.terms,
        status: p.status,
        sentAt: p.sentAt,
        viewedAt: p.viewedAt,
        signedAt: p.signedAt,
        signerName: p.signerName,
        pdfUrl: p.pdfUrl,
        signatureUrl: p.signatureUrl,
        validTill: p.validTill,
        createdById: rep?.id || founderUser.id,
        createdAt: p.sentAt || new Date(now.getTime() - 3 * 24 * 3600 * 1000),
      },
    });
  }

  // 13. Seed Notifications (For founder and sales reps)
  console.log("Seeding notifications with unread/read state...");
  const sampleNotifications = [
    {
      type: "proposal_signed",
      title: "Proposal Signed: Mirrors Luxury Salons",
      subtitle: "Vijay Deverakonda signed Premium Plan worth ₹1,65,000 net.",
      read: false, // Unread
      entityType: "proposal",
      entityIdx: 25,
    },
    {
      type: "lead_assigned",
      title: "New High-Priority Lead Assigned",
      subtitle: "Envi Salon & Spa (Lower Parel) was assigned to you.",
      read: false, // Unread
      entityType: "lead",
      entityIdx: 0,
    },
    {
      type: "meeting_scheduled",
      title: "Meeting Scheduled for Today at 11:00 AM",
      subtitle: "Demo walkthrough with Priya Sharma (Envi Salon).",
      read: false, // Unread
      entityType: "meeting",
      entityIdx: 0,
    },
    {
      type: "task_due",
      title: "Task Overdue: GST Collection",
      subtitle: "Follow up on GST certificate copy for Looks Salon.",
      read: false, // Unread
      entityType: "task",
      entityIdx: 3,
    },
    {
      type: "proposal_signed",
      title: "Proposal Signed: Head Turners MG Road",
      subtitle: "Kishore Kumar accepted Enterprise plan for ₹1,10,000 net.",
      read: true, // Read
      entityType: "proposal",
      entityIdx: 24,
    },
    {
      type: "payment_received",
      title: "Payment Received: ₹1,10,000",
      subtitle: "Annual subscription payment received via HDFC Bank transfer.",
      read: true, // Read
      entityType: "lead",
      entityIdx: 24,
    },
    {
      type: "lead_stage_changed",
      title: "Lead Stage Updated: Negotiation",
      subtitle: "Kaya Skin Clinic moved from Demo Completed to Negotiation.",
      read: true, // Read
      entityType: "lead",
      entityIdx: 16,
    },
    {
      type: "meeting_scheduled",
      title: "Meeting Scheduled for Today at 2:30 PM",
      subtitle: "On-site visit to Toni&Guy Indiranagar branch.",
      read: true, // Read
      entityType: "meeting",
      entityIdx: 1,
    },
  ];

  // Seed for founder@example.com so logged-in founder sees active notifications immediately
  for (let i = 0; i < sampleNotifications.length; i++) {
    const notif = sampleNotifications[i];
    const targetLead = createdLeads[notif.entityIdx % createdLeads.length];
    await prisma.notification.create({
      data: {
        userId: founderUser.id,
        type: notif.type,
        title: notif.title,
        subtitle: notif.subtitle,
        read: notif.read,
        entityType: notif.entityType,
        entityId: targetLead.id,
        createdAt: new Date(now.getTime() - (i * 4) * 3600 * 1000),
      },
    });
  }

  // Seed for sales execs as well
  for (const rep of [salesExec1, salesExec2, salesHeadUser].filter(Boolean)) {
    for (let i = 0; i < 4; i++) {
      const notif = sampleNotifications[i];
      const targetLead = createdLeads[i % createdLeads.length];
      await prisma.notification.create({
        data: {
          userId: rep.id,
          type: notif.type,
          title: notif.title,
          subtitle: notif.subtitle,
          read: i % 2 === 0,
          entityType: notif.entityType,
          entityId: targetLead.id,
          createdAt: new Date(now.getTime() - (i * 6) * 3600 * 1000),
        },
      });
    }
  }

  // 14. Seed Targets (For Revenue vs Target charts and quota attainment!)
  console.log("Seeding monthly sales targets (Jun 2026 - Dec 2026)...");
  const targetMonths = [
    new Date("2026-06-01T00:00:00.000Z"),
    new Date("2026-07-01T00:00:00.000Z"),
    new Date("2026-08-01T00:00:00.000Z"),
    new Date("2026-09-01T00:00:00.000Z"),
    new Date("2026-10-01T00:00:00.000Z"),
    new Date("2026-11-01T00:00:00.000Z"),
    new Date("2026-12-01T00:00:00.000Z"),
  ];

  const targetUsers = [
    { user: founderUser, baseTarget: 400000 },
    { user: salesHeadUser, baseTarget: 500000 },
    { user: salesExec1, baseTarget: 200000 },
    { user: salesExec2, baseTarget: 200000 },
    { user: salesExec3, baseTarget: 180000 },
    { user: salesExec4, baseTarget: 180000 },
  ].filter((t) => t.user);

  for (const { user, baseTarget } of targetUsers) {
    for (const m of targetMonths) {
      // Add small variance per month
      const monthNum = m.getUTCMonth();
      const amount = baseTarget + ((monthNum % 3) * 25000);
      await prisma.target.create({
        data: {
          userId: user.id,
          month: m,
          targetAmount: amount,
        },
      });
    }
  }

  console.log("=== Seeding Finished Successfully! ===");
}

main()
  .catch((err) => {
    console.error("Data seeding failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
