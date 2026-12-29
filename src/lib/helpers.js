export const isUuid = (value) =>
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export const fail = (res, status, message) =>
    res.status(status).json({ success: false, message });

export const serverError = (res, label, error, message) => {
    console.error(`${label}:`, error);
    return fail(res, 500, message);
};

export const parseFlexibleDate = (val) => {
    if (val === null || val === undefined) return null;
    if (typeof val === "string") {
        val = val.trim();
        if (val === "" || val.toLowerCase() === "null") return null;
    }
    if (val instanceof Date) {
        return Number.isNaN(val.getTime()) ? null : val;
    }

    // Handle epoch timestamps (number or 10-13 digit string)
    if (typeof val === "number" || /^\d{10,13}$/.test(val)) {
        const num = Number(val);
        const d = new Date(num < 1e11 ? num * 1000 : num);
        return Number.isNaN(d.getTime()) ? null : d;
    }

    if (typeof val === "string") {
        // 1. DD-MM-YYYY or DD/MM/YYYY with optional time and AM/PM
        const ddmmyyyyMatch = val.match(
            /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?)?$/i
        );
        if (ddmmyyyyMatch) {
            const [, day, month, year, rawHours, mins, secs, ampm] = ddmmyyyyMatch;
            let hours = rawHours ? parseInt(rawHours, 10) : 0;
            if (ampm) {
                const isPm = ampm.toUpperCase() === "PM";
                if (isPm && hours < 12) hours += 12;
                if (!isPm && hours === 12) hours = 0;
            }
            const parsed = new Date(
                parseInt(year, 10),
                parseInt(month, 10) - 1,
                parseInt(day, 10),
                hours,
                mins ? parseInt(mins, 10) : 0,
                secs ? parseInt(secs, 10) : 0
            );
            if (!Number.isNaN(parsed.getTime())) return parsed;
        }

        // 2. YYYY-MM-DD or YYYY/MM/DD with optional time and AM/PM
        const yyyymmddMatch = val.match(
            /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?)?$/i
        );
        if (yyyymmddMatch) {
            const [, year, month, day, rawHours, mins, secs, ampm] = yyyymmddMatch;
            let hours = rawHours ? parseInt(rawHours, 10) : 0;
            if (ampm) {
                const isPm = ampm.toUpperCase() === "PM";
                if (isPm && hours < 12) hours += 12;
                if (!isPm && hours === 12) hours = 0;
            }
            const parsed = new Date(
                parseInt(year, 10),
                parseInt(month, 10) - 1,
                parseInt(day, 10),
                hours,
                mins ? parseInt(mins, 10) : 0,
                secs ? parseInt(secs, 10) : 0
            );
            if (!Number.isNaN(parsed.getTime())) return parsed;
        }

        // 3. Fallback to native standard parser (ISO-8601, RFC2822, etc.)
        const standardDate = new Date(val);
        if (!Number.isNaN(standardDate.getTime())) {
            return standardDate;
        }
    }

    return null;
};
