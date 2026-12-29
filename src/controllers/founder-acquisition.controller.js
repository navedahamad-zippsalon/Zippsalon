import prisma from "../lib/prisma.js";
import { fail, serverError } from "../lib/helpers.js";
import { ONBOARDING_LABELS } from "../lib/onboarding.js";

// Stage SLAs in days (from spec: daysInStage > SLA => delayed)
const STAGE_SLA = {
  WAITING: 2,
  KYC_PENDING: 3,
  AGREEMENT_PENDING: 4,
  QC_PENDING: 2,
  GO_LIVE: 2,
};

const STAGE_LABELS = ONBOARDING_LABELS;
const activeAcquisitions = { OR: [{ founderStatus: null }, { founderStatus: { in: ["PENDING", "APPROVED"] } }] };

/**
 * 4.1 GET /api/founder/acquisition/kpis
 * Salons Waiting, KYC Pending, Agreement Pending, QC Pending, Go Live Pending, Avg Onboarding Time
 */
export const getAcquisitionKpis = async (req, res) => {
  try {
    const salons = await prisma.salon.findMany({
      where: activeAcquisitions,
      select: { onboardingStage: true, daysInStage: true },
    });

    const counts = {
      WAITING: 0,
      KYC_PENDING: 0,
      AGREEMENT_PENDING: 0,
      QC_PENDING: 0,
      GO_LIVE: 0,
      LIVE: 0,
    };

    let totalDays = 0;
    for (const s of salons) {
      if (counts[s.onboardingStage] !== undefined) {
        counts[s.onboardingStage] += 1;
      }
      totalDays += s.daysInStage || 0;
    }

    const avgDays = salons.length > 0 ? Math.round((totalDays / salons.length) * 10) / 10 : 0;

    const card = (key, label, value, unit = "count") => ({ key, label, value, unit });

    return res.status(200).json({
      success: true,
      data: [
        card("waiting", STAGE_LABELS.WAITING, counts.WAITING),
        card("kyc_pending", STAGE_LABELS.KYC_PENDING, counts.KYC_PENDING),
        card("agreement_pending", STAGE_LABELS.AGREEMENT_PENDING, counts.AGREEMENT_PENDING),
        card("qc_pending", STAGE_LABELS.QC_PENDING, counts.QC_PENDING),
        card("go_live_pending", STAGE_LABELS.GO_LIVE, counts.GO_LIVE),
        card("live", STAGE_LABELS.LIVE, counts.LIVE),
        card("avg_onboarding_time", "Average Days in Current Stage", avgDays, "days"),
      ],
      meta: { asOf: new Date().toISOString(), cached: false },
    });
  } catch (error) {
    return serverError(res, "Acquisition KPIs error", error, "Unable to load acquisition KPIs");
  }
};

/**
 * 4.2 GET /api/founder/acquisition/funnel
 * Onboarding Stage Breakdown (count of salons now in each stage)
 * Note: Spec issue 3 - This is a breakdown, not cumulative funnel
 */
export const getAcquisitionFunnel = async (req, res) => {
  try {
    const grouped = await prisma.salon.groupBy({
      where: activeAcquisitions,
      by: ["onboardingStage"],
      _count: { id: true },
    });

    const countMap = Object.fromEntries(grouped.map((g) => [g.onboardingStage, g._count.id]));

    const stages = [
      { key: "waiting", label: STAGE_LABELS.WAITING, count: countMap.WAITING || 0 },
      { key: "kyc_pending", label: STAGE_LABELS.KYC_PENDING, count: countMap.KYC_PENDING || 0 },
      { key: "agreement_pending", label: STAGE_LABELS.AGREEMENT_PENDING, count: countMap.AGREEMENT_PENDING || 0 },
      { key: "qc_pending", label: STAGE_LABELS.QC_PENDING, count: countMap.QC_PENDING || 0 },
      { key: "go_live", label: STAGE_LABELS.GO_LIVE, count: countMap.GO_LIVE || 0 },
      { key: "live", label: STAGE_LABELS.LIVE, count: countMap.LIVE || 0 },
    ];

    return res.status(200).json({
      success: true,
      data: { stages },
      meta: { asOf: new Date().toISOString(), cached: false },
    });
  } catch (error) {
    return serverError(res, "Acquisition breakdown error", error, "Unable to load stage breakdown");
  }
};

/**
 * 4.3 GET /api/founder/acquisition/onboarding-time
 * Average days spent in each stage (Waiting, KYC, Agreement, QC, Go Live)
 */
export const getAcquisitionOnboardingTime = async (req, res) => {
  try {
    const salons = await prisma.salon.findMany({
      where: activeAcquisitions,
      select: { onboardingStage: true, daysInStage: true },
    });

    const accum = {
      WAITING: { total: 0, count: 0 },
      KYC_PENDING: { total: 0, count: 0 },
      AGREEMENT_PENDING: { total: 0, count: 0 },
      QC_PENDING: { total: 0, count: 0 },
      GO_LIVE: { total: 0, count: 0 },
    };

    for (const s of salons) {
      if (accum[s.onboardingStage]) {
        accum[s.onboardingStage].total += s.daysInStage || 0;
        accum[s.onboardingStage].count += 1;
      }
    }

    // Actual average = observed days / matching salons. An empty stage has no
    // measured average; its SLA remains a separate target, not a fallback result.
    const calcAvg = (stage) =>
      accum[stage].count > 0 ? Math.round((accum[stage].total / accum[stage].count) * 10) / 10 : null;

    const stages = [
      { key: "waiting", label: STAGE_LABELS.WAITING, avgDays: calcAvg("WAITING"), targetSla: STAGE_SLA.WAITING },
      { key: "kyc_pending", label: STAGE_LABELS.KYC_PENDING, avgDays: calcAvg("KYC_PENDING"), targetSla: STAGE_SLA.KYC_PENDING },
      { key: "agreement_pending", label: STAGE_LABELS.AGREEMENT_PENDING, avgDays: calcAvg("AGREEMENT_PENDING"), targetSla: STAGE_SLA.AGREEMENT_PENDING },
      { key: "qc_pending", label: STAGE_LABELS.QC_PENDING, avgDays: calcAvg("QC_PENDING"), targetSla: STAGE_SLA.QC_PENDING },
      { key: "go_live", label: STAGE_LABELS.GO_LIVE, avgDays: calcAvg("GO_LIVE"), targetSla: STAGE_SLA.GO_LIVE },
    ];

    return res.status(200).json({
      success: true,
      data: { stages },
      meta: { asOf: new Date().toISOString(), cached: false },
    });
  } catch (error) {
    return serverError(res, "Onboarding time error", error, "Unable to load onboarding time");
  }
};

/**
 * 4.4 GET /api/founder/acquisition/salons
 * Salons in Pipeline table
 * Row: { salonId, name, city, stage, daysInStage, owner, status (on_track, delayed) }
 */
export const getAcquisitionSalons = async (req, res) => {
  try {
    const { stage, status, city, owner, page = 1, limit = 20 } = req.query;
    const pageNum = Math.max(1, parseInt(page, 10));
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10)));
    const skip = (pageNum - 1) * limitNum;

    const where = {};
    if (stage) where.onboardingStage = stage.toUpperCase();
    if (city) where.city = { contains: city, mode: "insensitive" };

    // Filter before count/skip/take. Filtering the returned page afterwards made
    // totals incorrect and could hide matching salons on later pages.
    if (status) {
      if (!["on_track", "delayed"].includes(status.toLowerCase())) {
        return fail(res, 400, "status must be on_track or delayed");
      }
      where.AND = [{ OR: Object.keys(ONBOARDING_LABELS).map((key) => ({
        onboardingStage: key,
        daysInStage: status.toLowerCase() === "delayed"
          ? { gt: STAGE_SLA[key] || 3 }
          : { lte: STAGE_SLA[key] || 3 },
      })) }];
    }

    const [total, salons] = await Promise.all([
      prisma.salon.count({ where }),
      prisma.salon.findMany({
        where,
        skip,
        take: limitNum,
        // Pending Founder decisions come first; legacy salons remain available through pagination.
        orderBy: [{ founderStatus: "asc" }, { daysInStage: "desc" }, { createdAt: "desc" }],
        include: { ownerExec: { select: { id: true, name: true } }, qcSubmission: { select: { id: true } } },
      }),
    ]);

    const rows = salons.map((s) => {
      const sla = STAGE_SLA[s.onboardingStage] || 3;
      const isDelayed = s.daysInStage > sla;
      return {
        salonId: s.id,
        submissionId: s.qcSubmission?.id || null,
        founderStatus: s.founderStatus,
        founderReason: s.founderReason,
        stageKey: s.onboardingStage,
        name: s.name,
        city: s.city,
        stage: STAGE_LABELS[s.onboardingStage] || s.onboardingStage,
        daysInStage: s.daysInStage,
        owner: s.ownerExec ? s.ownerExec.name : s.owner,
        status: isDelayed ? "delayed" : "on_track",
      };
    });


    return res.status(200).json({
      success: true,
      data: rows,
      meta: { page: pageNum, limit: limitNum, total, asOf: new Date().toISOString(), cached: false },
    });
  } catch (error) {
    return serverError(res, "Acquisition salons error", error, "Unable to load salon pipeline");
  }
};
