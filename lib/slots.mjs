import { DateTime, Interval } from "luxon";

// Calcola gli orari di inizio liberi in un giorno, dati gli orari di apertura
// e gli intervalli già occupati sul calendario.
export function freeSlots({ client, date, durationMinutes, busy, now = DateTime.now() }) {
  const zone = client.timezone;
  const day = DateTime.fromISO(date, { zone });
  if (!day.isValid) return { error: "Data non valida, usa il formato AAAA-MM-GG." };

  const today = now.setZone(zone).startOf("day");
  if (day < today) return { error: "La data è nel passato." };
  if (day > today.plus({ days: client.maxDaysAhead })) {
    return { error: `Si può prenotare al massimo ${client.maxDaysAhead} giorni in anticipo.` };
  }
  if (client.closedDates?.includes(day.toISODate())) return { slots: [], note: "Giorno di chiusura." };

  const ranges = client.openingHours[day.weekday] ?? [];
  if (ranges.length === 0) return { slots: [], note: "L'attività è chiusa in questo giorno." };

  const earliest = now.plus({ minutes: client.minNoticeMinutes });
  const busyIntervals = busy.map((b) =>
    Interval.fromDateTimes(DateTime.fromISO(b.start), DateTime.fromISO(b.end)),
  );

  const slots = [];
  for (const [open, close] of ranges) {
    const [oh, om] = open.split(":").map(Number);
    const [ch, cm] = close.split(":").map(Number);
    let start = day.set({ hour: oh, minute: om });
    const end = day.set({ hour: ch, minute: cm });
    while (start.plus({ minutes: durationMinutes }) <= end) {
      const slot = Interval.fromDateTimes(start, start.plus({ minutes: durationMinutes }));
      if (start >= earliest && !busyIntervals.some((b) => b.overlaps(slot))) {
        slots.push(start.toFormat("HH:mm"));
      }
      start = start.plus({ minutes: client.slotStepMinutes });
    }
  }
  return { slots };
}

// Controlla che un appuntamento cada dentro l'orario di apertura e sia libero.
export function isSlotBookable({ client, start, durationMinutes, busy, now = DateTime.now() }) {
  const dt = DateTime.fromISO(start, { zone: client.timezone });
  if (!dt.isValid) return false;
  const result = freeSlots({ client, date: dt.toISODate(), durationMinutes, busy, now });
  return Array.isArray(result.slots) && result.slots.includes(dt.toFormat("HH:mm"));
}
