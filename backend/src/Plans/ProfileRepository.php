<?php
declare(strict_types=1);

namespace Qadam\Plans;

/** Foydalanuvchi profili (profiles jadvali). Bo'sh qiymat = "ko'rsatilmagan" (''). */
final class ProfileRepository
{
    private const COLUMNS = ['grade' => 'grade', 'schoolRecord' => 'school_record', 'photo' => 'photo', 'certificate' => 'certificate'];

    public function __construct(private \PDO $pdo)
    {
    }

    /** @return array{grade:string,schoolRecord:string,photo:string,certificate:string} */
    public function get(int $userId): array
    {
        $st = $this->pdo->prepare('SELECT grade, school_record, photo, certificate FROM profiles WHERE user_id = ?');
        $st->execute([$userId]);
        $row = $st->fetch(\PDO::FETCH_ASSOC) ?: [];
        $out = [];
        foreach (self::COLUMNS as $key => $col) {
            $v = $row[$col] ?? null;
            $out[$key] = $v === null ? '' : (string)$v;
        }
        return $out;
    }

    /** To'liq almashtiradi (PUT). $clean — ProfileValidator::validate() natijasi. */
    public function put(int $userId, array $clean, string $now): void
    {
        $vals = [];
        foreach (self::COLUMNS as $key => $col) {
            $v = $clean[$key] ?? '';
            $vals[] = $v === '' ? null : $v;
        }
        $own = !$this->pdo->inTransaction();      // Api::importLocalState tashqi tranzaksiya ochgan bo'lishi mumkin
        $own && $this->pdo->beginTransaction();
        try {
            $up = $this->pdo->prepare('UPDATE profiles SET grade = ?, school_record = ?, photo = ?, certificate = ?, updated_at = ? WHERE user_id = ?');
            $up->execute([...$vals, $now, $userId]);
            if ($up->rowCount() === 0) {
                $exists = $this->pdo->prepare('SELECT 1 FROM profiles WHERE user_id = ?');
                $exists->execute([$userId]);
                if (!$exists->fetchColumn()) {
                    $ins = $this->pdo->prepare('INSERT INTO profiles (user_id, grade, school_record, photo, certificate, updated_at) VALUES (?, ?, ?, ?, ?, ?)');
                    $ins->execute([$userId, ...$vals, $now]);
                }
            }
            $own && $this->pdo->commit();
        } catch (\Throwable $e) {
            $own && $this->pdo->rollBack();
            throw $e;
        }
    }
}
