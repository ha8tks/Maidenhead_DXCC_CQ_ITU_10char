<?php
declare(strict_types=1);

// Reader for the .dat files (qra_osm.dat: DXCC entities, cq_osm.dat: CQ zones, itu_osm.dat: ITU zones):
// Maidenhead locator (2, 4 or 6 characters; of 8 or 10 the first 6 count) -> code(s). Format: README.md. PHP 7.4+.
//   $q = new QraDat(__DIR__ . '/../data/cq_osm.dat');   $q->lookup('JN97KM');   // [15]
// The file is read once into rectangles of 6-character cells, kept per 2-character field.
final class QraDat
{
    /** @var array<int, list<int>> field index (0..323) -> x0, x1, y0, y1, code, ... */
    private array $fields = [];

    public function __construct(string $file)
    {
        $lines = @file($file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
        if ($lines === false) {
            throw new \RuntimeException('cannot read ' . $file);
        }
        foreach ($lines as $line) {
            $line = trim($line);
            if ($line === '' || $line[0] === '#') {
                continue;
            }
            $i = strpos($line, ':');
            $code = (int) substr($line, 0, $i);
            $rest = trim(substr($line, $i + 1));
            foreach (explode(', ', substr($rest, 1, -1)) as $blk) {
                if (preg_match('/^([A-R]{2}(?:\d\d)?(?:[A-X]{2})?)(?:-([A-R]{2}(?:\d\d)?))?(?:\[\{(.*)\}\])?$/', trim($blk), $m) !== 1) {
                    throw new \RuntimeException('bad block: ' . $blk);
                }
                [$x0, $y0, $w] = self::corner($m[1]);
                [$x1, $y1] = (isset($m[2]) && $m[2] !== '') ? self::corner($m[2]) : [$x0, $y0];
                if (!isset($m[3])) {
                    $this->add($x0, $x1 + $w, $y0, $y1 + $w, $code);
                    continue;
                }
                foreach (explode(';', $m[3]) as $r) {   // one square with its cells: rectangles of the last two letters
                    [$s, $e] = strpos($r, '-') !== false ? explode('-', $r) : [$r, $r];
                    $this->add($x0 + ord($s[0]) - 65, $x0 + ord($e[0]) - 64, $y0 + ord($s[1]) - 65, $y0 + ord($e[1]) - 64, $code);
                }
            }
        }
    }

    /** x, y (6-character cells, 0..4319 from west / south) and the size of the named field / square / cell @return array{0:int,1:int,2:int} */
    private static function corner(string $t): array
    {
        $x = (ord($t[0]) - 65) * 240;
        $y = (ord($t[1]) - 65) * 240;
        $w = 240;
        if (strlen($t) >= 4) {
            $x += (int) $t[2] * 24;
            $y += (int) $t[3] * 24;
            $w = 24;
        }
        if (strlen($t) === 6) {
            $x += ord($t[4]) - 65;
            $y += ord($t[5]) - 65;
            $w = 1;
        }
        return [$x, $y, $w];
    }

    private function add(int $x0, int $x1, int $y0, int $y1, int $code): void
    {
        for ($fx = intdiv($x0, 240); $fx <= intdiv($x1 - 1, 240); $fx++) {
            for ($fy = intdiv($y0, 240); $fy <= intdiv($y1 - 1, 240); $fy++) {
                $k = $fx * 18 + $fy;
                if (!isset($this->fields[$k])) {
                    $this->fields[$k] = [];
                }
                array_push($this->fields[$k], $x0, $x1, $y0, $y1, $code);
            }
        }
    }

    /** [x0, x1, y0, y1] of the field / square / cell (x0 <= x < x1), or null when the locator is invalid @return array{0:int,1:int,2:int,3:int}|null */
    public static function cellRange(string $loc): ?array
    {
        $l = strtoupper(trim($loc));
        if (preg_match('/^[A-R]{2}(?:\d\d(?:[A-X]{2}(?:\d\d(?:[A-X]{2})?)?)?)?$/', $l) !== 1) {
            return null;
        }
        [$x, $y, $w] = self::corner(substr($l, 0, 6));
        return [$x, $x + $w, $y, $y + $w];
    }

    /** codes of the field / square / cell: every code whose area it overlaps, sorted; [] = none / invalid @return list<int> */
    public function lookup(string $loc): array
    {
        $r = self::cellRange($loc);
        if ($r === null) {
            return [];
        }
        [$x0, $x1, $y0, $y1] = $r;
        $a = $this->fields[intdiv($x0, 240) * 18 + intdiv($y0, 240)] ?? [];
        $out = [];
        for ($i = 0, $n = count($a); $i < $n; $i += 5) {
            if ($a[$i] < $x1 && $x0 < $a[$i + 1] && $a[$i + 2] < $y1 && $y0 < $a[$i + 3]) {
                $out[$a[$i + 4]] = true;
            }
        }
        $out = array_keys($out);
        sort($out);
        return $out;
    }
}
