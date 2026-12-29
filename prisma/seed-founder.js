// Seed Script for ZippSalon Founder Command Center (6 Months Historical Data)
import prisma from "../src/lib/prisma.js";
import { formatIstIso, istDate, getPastMonths } from "../src/lib/date-helpers.js";

async function seedFounderData() {
  console.log("🌱 Starting Founder Dashboard Data Seeding...");

  // 1. Get or find Founder User
  let founder = await prisma.user.findFirst({
    where: { role: "FOUNDER" },
  });

  if (!founder) {
    founder = await prisma.user.create({
      data: {
        name: "Suraj (Founder)",
        email: "founder@zippsalon.com",
        mobile: "9999900001",
        password: "hashedPassword123!",
        role: "FOUNDER",
        region: "Delhi NCR",
        isActive: true,
      },
    });
    console.log("Created Founder user:", founder.email);
  }

  // 2. User Preferences
  await prisma.userPreference.upsert({
    where: { userId: founder.id },
    create: {
      userId: founder.id,
      theme: "light",
      defaultRange: "30d",
      lastView: "dashboard",
    },
    update: {
      theme: "light",
      defaultRange: "30d",
    },
  });

  // 3. Calendar Events for Founder
  const now = new Date();
  await prisma.calendarEvent.deleteMany({ where: { userId: founder.id } });
  await prisma.calendarEvent.createMany({
    data: [
      {
        userId: founder.id,
        title: "Board of Directors Review",
        sub: "Monthly financial & runway review with investors",
        startAt: new Date(now.getTime() + 2 * 3600 * 1000),
        endAt: new Date(now.getTime() + 3.5 * 3600 * 1000),
        type: "investor",
        color: "#4f46e5",
        allDay: false,
      },
      {
        userId: founder.id,
        title: "Salon Partner Visit - Looks Salon",
        sub: "Connaught Place flagship onboarding inspection",
        startAt: new Date(now.getTime() + 24 * 3600 * 1000),
        endAt: new Date(now.getTime() + 26 * 3600 * 1000),
        type: "visit",
        color: "#059669",
        allDay: false,
      },
      {
        userId: founder.id,
        title: "Sprint 34 Product Demo",
        sub: "Engineering team walk-in appointment sync demo",
        startAt: new Date(now.getTime() + 48 * 3600 * 1000),
        endAt: new Date(now.getTime() + 49 * 3600 * 1000),
        type: "review",
        color: "#d97706",
        allDay: false,
      },
      {
        userId: founder.id,
        title: "GST Q3 Filing Deadline",
        sub: "Confirm statutory compliance with CFO",
        startAt: new Date(now.getTime() + 72 * 3600 * 1000),
        endAt: new Date(now.getTime() + 73 * 3600 * 1000),
        type: "deadline",
        color: "#dc2626",
        allDay: true,
      },
    ],
  });

  // 4. Salons
  console.log("Seeding Salons & Onboarding Stages...");
  const cities = ["Delhi NCR", "Mumbai", "Bengaluru", "Hyderabad", "Pune"];
  const salonNames = [
    "Looks Salon CP", "Geetanjali Salon Khan Market", "Toni&Guy Indiranagar",
    "BBLUNT Bandra", "Enrich Salon Koramangala", "Lakme Salon Jubilee Hills",
    "Jawed Habib Green Park", "Truefitt & Hill Colaba", "Femina Flaunt Viman Nagar",
    "Affinity Salon Saket", "Bounce Salon MG Road", "Studio 11 Gachibowli",
    "VLCC Wellness Centre", "Naturals Salon HSR Layout", "Cut & Style Noida",
    "Kapils Salon Andheri", "Scissors & Spikes Pune", "Blush Lounge Gurgaon",
    "Glamour Hub Whitefield", "Vurve Signature Salon", "Urban Cut Powell",
    "Monsoon Salon South Ex", "Kaya Skin Clinic Cyber Hub", "The Hair Story Powai"
  ];

  const stages = ["WAITING", "KYC_PENDING", "AGREEMENT_PENDING", "QC_PENDING", "GO_LIVE"];
  const createdSalons = [];

  for (let i = 0; i < salonNames.length; i++) {
    const stage = stages[i % stages.length];
    const isLive = i < 15; // 15 salons live
    const daysInStage = (i % 7) + 1; // some will breach SLA (>2, >3, >4)
    const isDelayed = daysInStage > 3;

    const s = await prisma.salon.create({
      data: {
        name: salonNames[i],
        owner: `Owner ${i + 1}`,
        mobile: `+9198${String(i).padStart(8, "0")}`,
        email: `salon${i + 1}@example.com`,
        city: cities[i % cities.length],
        region: cities[i % cities.length],
        address: `${10 + i}, Main Street Market`,
        gst: `07AAAAA${1000 + i}A1Z5`,
        plan: i % 2 === 0 ? "growth" : "enterprise",
        status: isDelayed ? "DELAYED" : "ON_TRACK",
        onboardingStage: isLive ? "GO_LIVE" : stage,
        daysInStage,
        goLiveAt: isLive ? new Date(now.getTime() - (180 - i * 10) * 86400 * 1000) : null,
        ownerExecId: founder.id,
      },
    });
    createdSalons.push(s);

    // Salon stage logs for onboarding turnaround analysis
    await prisma.salonStageLog.createMany({
      data: [
        { salonId: s.id, fromStage: null, toStage: "WAITING", daysInStage: 2, enteredAt: new Date(now.getTime() - 25 * 86400000), exitedAt: new Date(now.getTime() - 23 * 86400000) },
        { salonId: s.id, fromStage: "WAITING", toStage: "KYC_PENDING", daysInStage: 3, enteredAt: new Date(now.getTime() - 23 * 86400000), exitedAt: new Date(now.getTime() - 20 * 86400000) },
        { salonId: s.id, fromStage: "KYC_PENDING", toStage: "AGREEMENT_PENDING", daysInStage: 4, enteredAt: new Date(now.getTime() - 20 * 86400000), exitedAt: new Date(now.getTime() - 16 * 86400000) },
        { salonId: s.id, fromStage: "AGREEMENT_PENDING", toStage: "QC_PENDING", daysInStage: 2, enteredAt: new Date(now.getTime() - 16 * 86400000), exitedAt: new Date(now.getTime() - 14 * 86400000) },
        { salonId: s.id, fromStage: "QC_PENDING", toStage: "GO_LIVE", daysInStage: 2, enteredAt: new Date(now.getTime() - 14 * 86400000), exitedAt: null },
      ],
    });
  }

  // 5. Customers & Bookings
  console.log("Seeding Customers & Bookings...");
  const createdCustomers = [];
  for (let i = 0; i < 60; i++) {
    const cust = await prisma.customer.create({
      data: {
        name: `Customer ${i + 1}`,
        mobile: `+9197${String(i).padStart(8, "0")}`,
        city: cities[i % cities.length],
        firstBookingAt: new Date(now.getTime() - (150 - i * 2) * 86400 * 1000),
      },
    });
    createdCustomers.push(cust);
  }

  // Bookings across the past 6 months
  const bookingData = [];
  for (let i = 0; i < 200; i++) {
    const salon = createdSalons[i % createdSalons.length];
    const cust = createdCustomers[i % createdCustomers.length];
    const daysAgo = (i * 2) % 180;
    const bDate = new Date(now.getTime() - daysAgo * 86400 * 1000);

    bookingData.push({
      salonId: salon.id,
      customerId: cust.id,
      source: i % 3 === 0 ? "crm" : "app",
      amount: 450 + (i % 20) * 150,
      status: "COMPLETED",
      bookingDate: bDate,
      createdAt: bDate,
    });
  }
  // Add bookings for TODAY
  for (let i = 0; i < 15; i++) {
    const salon = createdSalons[i % createdSalons.length];
    const cust = createdCustomers[i % createdCustomers.length];
    bookingData.push({
      salonId: salon.id,
      customerId: cust.id,
      source: i % 2 === 0 ? "app" : "crm",
      amount: 800 + i * 200,
      status: "COMPLETED",
      bookingDate: now,
      createdAt: now,
    });
  }
  await prisma.booking.createMany({ data: bookingData });

  // 6. Subscriptions
  console.log("Seeding Subscriptions...");
  const subData = [];
  for (let i = 0; i < createdSalons.length; i++) {
    const isMonthly = i % 3 !== 0;
    const isTrial = i >= 20;
    subData.push({
      salonId: createdSalons[i].id,
      planId: i % 2 === 0 ? "growth" : "enterprise",
      amount: isMonthly ? (i % 2 === 0 ? 4999 : 8999) : (i % 2 === 0 ? 49990 : 89990),
      interval: isMonthly ? "MONTHLY" : "ANNUAL",
      status: isTrial ? "TRIAL" : "ACTIVE",
      trialEndsAt: isTrial ? new Date(now.getTime() + 10 * 86400 * 1000) : null,
      convertedAt: !isTrial && i < 15 ? new Date(now.getTime() - 60 * 86400 * 1000) : null,
      startedAt: new Date(now.getTime() - 120 * 86400 * 1000),
      renewsAt: new Date(now.getTime() + (15 + (i % 60)) * 86400 * 1000),
    });
  }
  await prisma.subscription.createMany({ data: subData });

  // 7. Revenue Events (4 lines)
  console.log("Seeding Revenue Events...");
  await prisma.revenueEvent.deleteMany();
  const lines = ["subscription", "marketplace", "gateway", "app"];
  const revEvents = [];
  for (let i = 1; i < 180; i++) {
    const daysAgo = i;
    const d = new Date(now.getTime() - daysAgo * 86400 * 1000);
    for (const l of lines) {
      revEvents.push({
        salonId: createdSalons[i % createdSalons.length].id,
        line: l,
        amount: l === "subscription" ? 25000 : l === "marketplace" ? 12500 : l === "gateway" ? 7500 : 5000,
        capturedAt: d,
        createdAt: d,
      });
    }
  }
  // Today's revenue events
  for (const l of lines) {
    revEvents.push({
      salonId: createdSalons[0].id,
      line: l,
      amount: l === "subscription" ? 150000 : l === "marketplace" ? 75000 : l === "gateway" ? 45000 : 30000,
      capturedAt: now,
      createdAt: now,
    });
  }
  await prisma.revenueEvent.createMany({ data: revEvents });

  // 8. Revenue Targets (Past 6 months + 3 future months)
  const pastMonths = getPastMonths(6, now);
  const targetAmounts = [8600000, 9200000, 10500000, 11500000, 12200000, 13500000];
  for (let i = 0; i < pastMonths.length; i++) {
    await prisma.revenueTarget.upsert({
      where: { month: pastMonths[i] },
      create: { month: pastMonths[i], targetAmount: targetAmounts[i] || 10000000 },
      update: { targetAmount: targetAmounts[i] || 10000000 },
    });
  }

  // 9. Finance: Invoices, Expenses, Payroll, GST, Cash Ledger
  console.log("Seeding Finance Data (Invoices, Expenses, Runway)...");
  for (let i = 0; i < 30; i++) {
    const isPaid = i < 22;
    const isOverdue = i >= 26;
    const invNumber = `INV-2026-${String(i + 1).padStart(4, "0")}`;
    await prisma.invoice.upsert({
      where: { number: invNumber },
      create: {
        salonId: createdSalons[i % createdSalons.length].id,
        number: invNumber,
        amount: 5000 + i * 500,
        gst: (5000 + i * 500) * 0.18,
        status: isPaid ? "paid" : isOverdue ? "overdue" : "pending",
        dueDate: isOverdue ? new Date(now.getTime() - 10 * 86400000) : new Date(now.getTime() + 15 * 86400000),
        issuedAt: new Date(now.getTime() - 25 * 86400000),
        paidAt: isPaid ? new Date(now.getTime() - 5 * 86400000) : null,
      },
      update: {
        amount: 5000 + i * 500,
        gst: (5000 + i * 500) * 0.18,
        status: isPaid ? "paid" : isOverdue ? "overdue" : "pending",
        dueDate: isOverdue ? new Date(now.getTime() - 10 * 86400000) : new Date(now.getTime() + 15 * 86400000),
        issuedAt: new Date(now.getTime() - 25 * 86400000),
        paidAt: isPaid ? new Date(now.getTime() - 5 * 86400000) : null,
      },
    });
  }

  for (const m of pastMonths) {
    await prisma.payroll.upsert({
      where: { month: m },
      create: { month: m, total: 1850000, headcount: 14, status: "PAID" },
      update: { total: 1850000, headcount: 14 },
    });
    await prisma.gstFiling.upsert({
      where: { month: m },
      create: { month: m, liability: 450000, status: "filed", filedAt: now },
      update: { liability: 450000 },
    });
    await prisma.expense.createMany({
      data: [
        { category: "salaries", amount: 1850000, month: m, vendor: "Payroll" },
        { category: "cloud", amount: 125000, month: m, vendor: "AWS / Supabase" },
        { category: "marketing", amount: 350000, month: m, vendor: "Google / Meta Ads" },
        { category: "office", amount: 80000, month: m, vendor: "WeWork" },
      ],
    });
  }

  // Cash Ledger (Cash in bank ~3.24 Crore falling to ~2.20 Crore or growing)
  for (let i = 180; i >= 0; i -= 10) {
    const d = new Date(now.getTime() - i * 86400000);
    await prisma.cashLedger.create({
      data: {
        date: d,
        balance: 32400000 - (180 - i) * 50000,
        inflow: 1200000,
        outflow: 1700000,
      },
    });
  }

  // 10. Customer Success: Tickets, NPS, Health Scores, Training Requests
  console.log("Seeding CS Health Scores & Support Tickets...");
  for (let i = 0; i < createdSalons.length; i++) {
    const salon = createdSalons[i];
    const isLowHealth = i < 4; // 4 salons with low health (< 55)

    await prisma.healthScore.create({
      data: {
        salonId: salon.id,
        score: isLowHealth ? 42.5 : 82.0 + (i % 15),
        factors: {
          booking: isLowHealth ? 30 : 85,
          feature: isLowHealth ? 40 : 90,
          support: isLowHealth ? 35 : 80,
          nps: isLowHealth ? 50 : 85,
          payment: isLowHealth ? 60 : 100,
        },
        computedAt: now,
      },
    });

    await prisma.npsResponse.create({
      data: {
        salonId: salon.id,
        score: isLowHealth ? 4 : 8 + (i % 3),
        feedback: isLowHealth ? "Needs help setting up catalog" : "Great platform, loving the walk-in billing!",
      },
    });

    if (i < 8) {
      await prisma.ticket.create({
        data: {
          salonId: salon.id,
          title: `Printer sync issue - Terminal ${i + 1}`,
          priority: isLowHealth ? "HIGH" : "MEDIUM",
          status: isLowHealth ? "OPEN" : "RESOLVED",
          escalated: isLowHealth,
          openedAt: new Date(now.getTime() - 2 * 86400000),
          slaDueAt: new Date(now.getTime() + 24 * 3600000),
        },
      });
    }

    if (i < 5) {
      await prisma.trainingRequest.create({
        data: {
          salonId: salon.id,
          status: "PENDING",
          dueDate: new Date(now.getTime() + 3 * 86400000),
        },
      });
    }
  }

  // 11. Alerts & Notifications
  console.log("Seeding Alerts...");
  await prisma.alert.createMany({
    data: [
      { severity: "critical", source: "technology", title: "API Gateway Latency Spike (+120ms)", subtitle: "Mumbai region edge gateway responding slower than SLA", status: "open" },
      { severity: "critical", source: "finance", title: "Subscription Payment Failed for Looks CP", subtitle: "Card mandate declined by issuing bank", status: "open" },
      { severity: "warning", source: "customer-success", title: "Churn Risk: Toni&Guy Indiranagar", subtitle: "Booking volume dropped 45% over past 14 days", status: "open" },
      { severity: "warning", source: "acquisition", title: "3 Salons QC Pending > 48 Hours", subtitle: "Requires founder approval to move to Go Live", status: "open" },
      { severity: "info", source: "technology", title: "Mobile App v3.4.2 Released to Play Store", subtitle: "Rollout at 20% staged progression", status: "open" },
    ],
  });

  // 12. Marketplace: Vendors, Orders, Settlements
  console.log("Seeding Marketplace Data...");
  const vendors = [
    { name: "L'Oréal Professionnel India", category: "Hair Care" },
    { name: "Schwarzkopf Professional", category: "Color & Highlights" },
    { name: "Dyson Professional Supplies", category: "Appliances & Styling" },
    { name: "Lotus Professional Wellness", category: "Skin & Spa" },
    { name: "OPI Nail Systems", category: "Nails & Care" },
  ];

  for (const v of vendors) {
    const vendor = await prisma.vendor.create({
      data: { name: v.name, category: v.category, status: "ACTIVE" },
    });

    for (let i = 0; i < 15; i++) {
      await prisma.marketplaceOrder.create({
        data: {
          vendorId: vendor.id,
          salonId: createdSalons[i % createdSalons.length].id,
          category: v.category,
          gmv: 4500 + i * 500,
          commission: (4500 + i * 500) * 0.12,
          status: "DELIVERED",
          createdAt: new Date(now.getTime() - (i * 3) * 86400000),
        },
      });
    }

    await prisma.settlement.create({
      data: {
        vendorId: vendor.id,
        amount: 45000,
        status: "pending",
        createdAt: now,
      },
    });
  }

  // 13. Product & Technology: AppMetricDaily & Releases
  console.log("Seeding Product Daily Metrics & Releases...");
  for (let i = 60; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400000);
    await prisma.appMetricDaily.upsert({
      where: { date: d },
      create: {
        date: d,
        dau: 1850 + Math.floor(Math.sin(i) * 200),
        mau: 24500,
        crashRate: 0.04,
        apiUptime: 99.98,
        downloads: 120 + (i % 30),
        rating: 4.6,
      },
      update: {
        dau: 1850 + Math.floor(Math.sin(i) * 200),
        mau: 24500,
      },
    });
  }

  await prisma.release.createMany({
    data: [
      { version: "v3.4.0", releasedAt: new Date(now.getTime() - 45 * 86400000), sprintProgress: 100, criticalBugs: 0 },
      { version: "v3.4.1", releasedAt: new Date(now.getTime() - 20 * 86400000), sprintProgress: 100, criticalBugs: 1 },
      { version: "v3.4.2", releasedAt: now, sprintProgress: 68, criticalBugs: 2 },
    ],
  });

  // 14. Feature Flags
  await prisma.featureFlag.createMany({
    data: [
      { featureKey: "instant_walkin_billing", rolloutPct: 100, isEnabled: true, audience: "all", notes: "Enabled globally" },
      { featureKey: "marketplace_vendor_direct", rolloutPct: 50, isEnabled: true, audience: "beta_salons", notes: "Direct ordering beta" },
      { featureKey: "ai_stylist_recommendations", rolloutPct: 0, isEnabled: false, audience: "internal", notes: "Deferred" },
    ],
    skipDuplicates: true,
  });

  // 15. Metric Snapshots (historical trends for fast chart rendering)
  console.log("Seeding Historical Metric Snapshots for Charts...");
  for (let i = 0; i < pastMonths.length; i++) {
    const m = pastMonths[i];
    const mDate = istDate(parseInt(m.split("-")[0], 10), parseInt(m.split("-")[1], 10), 1);

    const snapshots = [
      { metricKey: "revenue", value: 8600000 + i * 900000 },
      { metricKey: "target", value: targetAmounts[i] || 9000000 },
      { metricKey: "mrr", value: 3400000 + i * 200000 },
      { metricKey: "active_salons", value: 120 + i * 15 },
      { metricKey: "customers", value: 18000 + i * 2500 },
      { metricKey: "dau", value: 1200 + i * 150 },
      { metricKey: "mau", value: 15000 + i * 2000 },
    ];

    for (const snap of snapshots) {
      await prisma.metricSnapshot.upsert({
        where: {
          date_metricKey: {
            date: mDate,
            metricKey: snap.metricKey,
          },
        },
        create: {
          date: mDate,
          metricKey: snap.metricKey,
          value: snap.value,
        },
        update: {
          value: snap.value,
        },
      });
    }
  }

  console.log("✅ Founder Dashboard Seed Complete! All 24 tables populated with 6 months of data.");
}

seedFounderData()
  .catch((e) => {
    console.error("❌ Seed failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

