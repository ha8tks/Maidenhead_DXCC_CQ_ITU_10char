<?php
declare(strict_types=1);

require_once __DIR__ . '/QraDat.php';

// Maidenhead locator of 2, 4, 6, 8 or 10 characters -> code(s): DXCC entity, CQ zone or ITU zone. PHP 7.4+ (zlib).
// A 6-character cell inside one area is answered from the .dat file (QraDat.php); in a border or coast cell the
// <x>_fine10.bin file holds the owner(s) of each of its 240 x 240 10-character squares (an 8-character locator there
// gets every code of its 24 x 24 squares).
//   $q = new Qra10(__DIR__ . '/../data/qra_osm.dat', __DIR__ . '/../data/qra_osm_fine10.bin');
//   $q->lookup('JN97KM45AB');   // [239]
// The fine10 file is not read whole: only its index (once) and one compressed group of 32 cells per new place.
// Format: README.md. MIT license.
final class Qra10
{
    private QraDat $dat;
    /** @var resource */
    private $f;
    private int $n;
    private int $g;
    private int $d;
    /** @var list<int> sorted keys (y * 4320 + x) of the border cells */
    private array $keys;
    /** @var list<int> */
    private array $gs;
    /** @var list<list<int>> */
    private array $combos = [[]];
    /** @var array<int, string> */
    private array $groups = [];

    public function __construct(string $dat, string $fine10)
    {
        $this->dat = new QraDat($dat);
        $f = @fopen($fine10, 'rb');
        if ($f === false) {
            throw new \RuntimeException('cannot read ' . $fine10);
        }
        $this->f = $f;
        $h = (string) fread($f, 24);
        if (substr($h, 0, 8) !== 'QRA6F10A') {
            throw new \RuntimeException('not a QRA6F10A file: ' . $fine10);
        }
        [, $this->n, $nc, $this->g, $ng] = array_values(unpack('a8m/Vn/Vnc/Vg/Vng', $h));
        $this->keys = array_values(unpack('V*', (string) fread($f, 4 * $this->n)));
        $this->gs = array_values(unpack('V*', (string) fread($f, 4 * ($ng + 1))));
        $this->d = 24 + 4 * $this->n + 4 * ($ng + 1);
        fseek($f, $this->d + $this->gs[$ng]);
        $b = (string) stream_get_contents($f);
        $p = 0;
        for ($i = 0; $i < $nc; $i++) {
            $k = self::vi($b, $p);
            $c = [];
            for ($j = 0; $j < $k; $j++) {
                $c[] = self::vi($b, $p);
            }
            $this->combos[] = $c;
        }
    }

    private static function vi(string $b, int &$p): int
    {
        $v = 0;
        $s = 0;
        do {
            $x = ord($b[$p++]);
            $v |= ($x & 127) << $s;
            $s += 7;
        } while ($x >= 128);
        return $v;
    }

    public static function valid(string $loc): bool
    {
        return preg_match('/^[A-R]{2}(?:\d\d(?:[A-X]{2}(?:\d\d(?:[A-X]{2})?)?)?)?$/', strtoupper(trim($loc))) === 1;
    }

    /** codes of the locator, sorted; [] = none (for DXCC: not on land) or invalid locator @return list<int> */
    public function lookup(string $loc): array
    {
        $l = strtoupper(trim($loc));
        if (!self::valid($l)) {
            return [];
        }
        if (strlen($l) <= 6) {
            return $this->dat->lookup($l);
        }
        $x = (ord($l[0]) - 65) * 240 + (int) $l[2] * 24 + ord($l[4]) - 65;
        $y = (ord($l[1]) - 65) * 240 + (int) $l[3] * 24 + ord($l[5]) - 65;
        $i = $this->index($y * 4320 + $x);
        if ($i < 0) {   // not a border cell: the whole cell has the same owner(s)
            return $this->dat->lookup(substr($l, 0, 6));
        }
        $c0 = (int) $l[6] * 24;
        $r0 = (int) $l[7] * 24;
        if (strlen($l) === 10) {
            $c0 += ord($l[8]) - 65;
            $r0 += ord($l[9]) - 65;
            return $this->area($i, $c0, $c0 + 1, $r0, $r0 + 1);
        }
        return $this->area($i, $c0, $c0 + 24, $r0, $r0 + 24);
    }

    /** position of the 6-character cell among the border cells, or -1 */
    private function index(int $key): int
    {
        $lo = 0;
        $hi = $this->n - 1;
        while ($lo <= $hi) {
            $m = ($lo + $hi) >> 1;
            if ($this->keys[$m] < $key) {
                $lo = $m + 1;
            } elseif ($this->keys[$m] > $key) {
                $hi = $m - 1;
            } else {
                return $m;
            }
        }
        return -1;
    }

    private function group(int $g): string
    {
        if (!isset($this->groups[$g])) {
            if (count($this->groups) > 64) {
                $this->groups = [];
            }
            fseek($this->f, $this->d + $this->gs[$g]);
            $raw = (string) fread($this->f, $this->gs[$g + 1] - $this->gs[$g]);
            $d = gzinflate($raw);
            if ($d === false) {
                throw new \RuntimeException('damaged fine10 group ' . $g);
            }
            $this->groups[$g] = $d;
        }
        return $this->groups[$g];
    }

    /** codes of squares $col0 <= col < $col1, $row0 <= row < $row1 (0..239) of border cell $i @return list<int> */
    private function area(int $i, int $col0, int $col1, int $row0, int $row1): array
    {
        $d = $this->group(intdiv($i, $this->g));
        $p = 0;
        for ($k = 0; $k < $i % $this->g; $k++) {
            $ln = self::vi($d, $p);
            $p += $ln;
        }
        self::vi($d, $p);
        $out = [];
        $e = [];
        $c = [];
        for ($r = 0; $r < $row1; $r++) {   // rows south to north: 6 = new row, 3 = same as before, 5 = east ends moved
            $op = $r === 0 ? 6 : self::vi($d, $p);
            if ($op === 5) {
                $ne = [];
                for ($k = 0, $m = count($c) - 1; $k < $m; $k++) {
                    $z = self::vi($d, $p);
                    $ne[] = $e[$k] + (($z & 1) ? -(($z + 1) >> 1) : ($z >> 1));
                }
                $ne[] = 240;
                $e = $ne;
            } elseif ($op !== 3) {
                $k = self::vi($d, $p);
                $e = [];
                $c = [];
                $x = 0;
                for ($j = 0; $j < $k; $j++) {
                    $x += self::vi($d, $p);
                    $e[] = $x;
                    $c[] = self::vi($d, $p);
                }
            }
            if ($r < $row0) {
                continue;
            }
            for ($k = 0, $s = 0, $m = count($e); $k < $m && $s < $col1; $s = $e[$k], $k++) {
                if ($e[$k] > $col0) {
                    foreach ($this->combos[$c[$k]] as $code) {
                        $out[$code] = true;
                    }
                }
            }
        }
        $out = array_keys($out);
        sort($out);
        return $out;
    }
}

if (PHP_SAPI === 'cli' && isset($argv) && realpath($argv[0]) === __FILE__) {
    if ($argc < 4) {
        fwrite(STDERR, "usage: php Qra10.php <x_osm.dat> <x_osm_fine10.bin> <locator> [...]\n");
        exit(1);
    }
    $q = new Qra10($argv[1], $argv[2]);
    foreach (array_slice($argv, 3) as $a) {
        echo $a, ' ', json_encode($q->lookup($a)), "\n";
    }
}
