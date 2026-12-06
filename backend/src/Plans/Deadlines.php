<?php
declare(strict_types=1);

namespace Qadam\Plans;

/**
 * Muddat va ariza holati — logic.js: deadlineFor(), applicationState() nusxasi.
 * Vaqt tashqaridan beriladi ($now), yashirin "hozir" faqat $now === null bo'lganda.
 */
final class Deadlines
{
    public const TBD = 'Дата уточняется';

    /** `now` (string | DateTimeInterface | null) -> UTC `YYYY-MM-DD`. */
    public static function todayIso(string|\DateTimeInterface|null $now): string
    {
        if ($now instanceof \DateTimeInterface) {
            $d = \DateTimeImmutable::createFromInterface($now);
        } elseif (is_string($now) && $now !== '') {
            $d = new \DateTimeImmutable($now, new \DateTimeZone('UTC'));
        } else {
            $d = new \DateTimeImmutable('now', new \DateTimeZone('UTC'));
        }
        return $d->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d');
    }

    /**
     * Talab muddati -> {state, date, from, cycle, label, archived, archive, personal}
     *  state: open | closed | unknown | personal.
     * Arxiv sana (boshqa sikl) hech qachon 'open' bo'lmaydi: u `archive` da alohida.
     */
    public static function deadlineFor(array $program, ?array $req, string|\DateTimeInterface|null $now, mixed $personalDate = null): array
    {
        $today = self::todayIso($now);
        $out = [
            'state' => 'unknown', 'date' => null, 'from' => null, 'cycle' => $program['admissionCycle'] ?? null,
            'label' => self::TBD, 'archived' => false, 'archive' => null, 'personal' => false,
        ];
        $d = $req['deadline'] ?? null;
        $arch = $req['archivedDeadlines'] ?? null;
        if (is_array($arch) && count($arch) > 0 && is_array($arch[0] ?? null)) {
            $a = $arch[0];
            $out['archive'] = ['date' => $a['date'] ?? null, 'cycle' => $a['cycle'] ?? null, 'label' => Js::or($a['label'] ?? null, null)];
        }
        if (is_array($d) && Js::isIso($d['date'] ?? null) && ($d['cycle'] ?? null) === ($program['admissionCycle'] ?? null)
            && in_array($d['confidence'] ?? null, Evaluator::CONFIRMED, true)) {
            $out['date'] = $d['date'];
            $out['from'] = Js::or($d['from'] ?? null, null);
            $out['cycle'] = $d['cycle'];
            $out['label'] = Js::or($d['label'] ?? null, null);
            $out['state'] = $d['date'] < $today ? 'closed' : 'open';
            $out['archived'] = $out['state'] === 'closed';
            return $out;
        }
        if (Js::isIso($personalDate)) {
            $out['state'] = 'personal';
            $out['date'] = $personalDate;
            $out['personal'] = true;
            $out['label'] = 'Личный';
        }
        return $out;
    }

    /** Dastur darajasidagi ariza holati: {state: closed|open|not-open|unknown, canApply, url, label, portal}. */
    public static function applicationState(array $program, string|\DateTimeInterface|null $now): array
    {
        $today = self::todayIso($now);
        $raw = $program['applicationUrl'] ?? null;
        $url = is_string($raw) && preg_match('#^https://#i', $raw) === 1 ? $raw : null;
        $w = $program['applicationWindow'] ?? null;
        $state = 'unknown';
        if (is_array($w) && ($w['cycle'] ?? null) === ($program['admissionCycle'] ?? null) && Js::isIso($w['close'] ?? null)
            && in_array($w['confidence'] ?? null, Evaluator::CONFIRMED, true)) {
            if ($w['close'] < $today) {
                $state = 'closed';
            } elseif (Js::isIso($w['open'] ?? null) && $w['open'] > $today) {
                $state = 'not-open';
            } else {
                $state = 'open';
            }
        }
        if ($state === 'closed') {
            $label = 'Приём закрыт (' . Js::str($program['admissionCycle'] ?? null) . ', до ' . $w['close'] . ')';
        } elseif ($state === 'unknown') {
            $label = self::TBD;
        } else {
            $label = $url !== null ? 'Перейти к подаче' : 'Адрес подачи уточняется';
        }
        return [
            'state' => $state,
            'canApply' => $state !== 'closed' && $url !== null,
            'url' => $state === 'closed' ? null : $url,
            'label' => $label,
            'portal' => Js::or($program['applicationPortal'] ?? null, null),
        ];
    }
}
