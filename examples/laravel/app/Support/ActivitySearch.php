<?php

namespace App\Support;

use Normalizer;
use stdClass;
use Symfony\Polyfill\Mbstring\Mbstring;

final class ActivitySearch
{
    public static function documentColumns(stdClass $doc, string $key): array
    {
        $heading = '';
        $nodes = [$doc->root];
        while ($nodes !== []) {
            $node = array_pop($nodes);
            if (($node->id ?? null) === 'activity-title') {
                $title = self::trim(self::nodeText($node));
                if ($title !== '') {
                    $heading = $title;
                    break;
                }
            }
            if ($heading === '' && ($node->tagName ?? null) === 'h1') {
                $heading = self::trim(self::nodeText($node));
            }
            foreach (array_reverse($node->children ?? []) as $child) {
                $nodes[] = $child;
            }
        }
        $title = $heading !== '' ? $heading : self::trim($doc->meta->title ?? '');
        if ($title === '') {
            $title = $key;
        }

        return ['document_title' => $title, 'search_title' => self::fold($title)];
    }

    public static function identity(string $key, ?string $workspaceName): string
    {
        return self::fold($key."\n".$workspaceName);
    }

    public static function queryText(string $input): string
    {
        return trim(preg_replace('/[\s\x{feff}]+/u', ' ', Normalizer::normalize($input)));
    }

    public static function terms(string $query): array
    {
        return $query === '' ? [] : array_unique(explode(' ', self::fold($query)));
    }

    private static function fold(string $value): string
    {
        $mode = defined('MB_CASE_FOLD') ? MB_CASE_FOLD : Mbstring::MB_CASE_FOLD;

        return Normalizer::normalize(mb_convert_case(Normalizer::normalize($value), $mode, 'UTF-8'));
    }

    private static function trim(string $value): string
    {
        return preg_replace('/\A[\s\x{feff}]++|(?<![\s\x{feff}])[\s\x{feff}]++\z/u', '', $value);
    }

    private static function nodeText(stdClass $node): string
    {
        $text = $node->content ?? '';
        foreach ($node->children ?? [] as $child) {
            $text .= self::nodeText($child);
        }

        return $text;
    }
}
