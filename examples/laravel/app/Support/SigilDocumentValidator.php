<?php

declare(strict_types=1);

namespace App\Support;

use DateTimeImmutable;
use Illuminate\Validation\ValidationException;
use JsonException;
use stdClass;

/**
 * Admission policy for this native-block Laravel example, not the complete Sigil format.
 * Validate raw JSON objects without normalizing, stripping, or mutating document data.
 */
final class SigilDocumentValidator
{
    public const NODE_TYPES = ['section', 'column', 'text', 'image', 'button'];

    public const TAGS = [
        'section', 'div', 'article', 'header', 'footer', 'main', 'nav', 'aside',
        'p', 'span', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'em', 'u', 's', 'mark', 'b', 'i',
        'sup', 'sub', 'small', 'blockquote', 'cite', 'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'a', 'button',
        'table', 'caption', 'thead', 'tbody', 'tr', 'th', 'td',
        'img', 'picture', 'source', 'figure', 'figcaption', 'details', 'summary', 'hr', 'br',
    ];

    public const STYLE_PROPERTIES = [
        'box-sizing', 'width', 'min-width', 'max-width', 'height', 'min-height', 'max-height',
        'display', 'flex', 'flex-flow', 'flex-direction', 'flex-wrap', 'flex-grow', 'flex-shrink', 'flex-basis',
        'align-items', 'align-self', 'align-content', 'justify-content', 'justify-items',
        'justify-self', 'gap', 'row-gap', 'column-gap', 'grid-gap', 'grid-row-gap', 'grid-column-gap',
        'grid-template-columns', 'grid-template-rows', 'grid-auto-flow',
        'grid-column', 'grid-row', 'margin', 'margin-inline', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
        'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
        'overflow', 'overflow-x', 'overflow-y', 'overflow-wrap', 'color', 'background', 'background-color', 'background-image',
        'border', 'border-width', 'border-style', 'border-color', 'border-radius',
        'border-top', 'border-right', 'border-bottom', 'border-left',
        'border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius',
        'box-shadow',
        'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing',
        'text-align', 'text-transform', 'text-decoration', 'white-space', 'word-break', 'text-wrap-style',
        'list-style', 'list-style-type', 'appearance', 'cursor', 'opacity', 'transform', 'rotate', 'scale',
        'object-fit', 'object-position', 'aspect-ratio',
    ];

    public const STYLE_FUNCTIONS = [
        'rgb', 'rgba', 'hsl', 'hsla', 'linear-gradient', 'radial-gradient',
        'repeating-linear-gradient', 'repeating-radial-gradient', 'minmax', 'repeat',
        'calc', 'min', 'max', 'clamp', 'fit-content', 'translate', 'translatex', 'translatey',
        'scale', 'scalex', 'scaley', 'rotate',
    ];

    private const DEVICES = ['desktop', 'tablet', 'mobile'];

    private const NODE_FIELDS = [
        'id', 'type', 'tagName', 'attributes', 'style', 'responsiveStyles',
        'className', 'content', 'children', 'name', 'locked', 'hidden', 'hiddenOn', 'contentsSource',
    ];

    /** Returns the byte length of the validated compact document. */
    public function validate(object $doc): int
    {
        $this->object($doc, 'doc');
        try {
            $json = json_encode($doc, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_LINE_TERMINATORS);
        } catch (JsonException) {
            $this->fail('doc', 'must contain finite, valid UTF-8 JSON values');
        }
        $bytes = strlen($json);
        if ($bytes > (int) config('sigil.document.max_bytes', 1048576)) {
            $this->fail('doc', 'exceeds the document byte limit');
        }
        $this->fields($doc, ['version', 'root', 'meta', 'stylesheets'], 'doc');
        if (($doc->version ?? null) !== 1) {
            $this->fail('doc.version', 'must be integer 1');
        }
        $seen = [];
        $count = 0;
        $this->node($doc->root ?? null, 'doc.root', 1, $seen, $count);
        if (property_exists($doc, 'meta')) {
            $this->meta($doc->meta);
        }
        if (property_exists($doc, 'stylesheets')) {
            $this->stylesheets($doc->stylesheets);
        }

        return $bytes;
    }

    /** @param array<string, true> $seen */
    private function node(mixed $node, string $path, int $depth, array &$seen, int &$count, bool $inPicture = false): void
    {
        if ($depth > (int) config('sigil.document.max_depth', 32)) {
            $this->fail($path, 'exceeds the node depth limit');
        }
        if (++$count > (int) config('sigil.document.max_nodes', 5000)) {
            $this->fail($path, 'exceeds the node count limit');
        }
        $this->object($node, $path);
        $this->fields($node, self::NODE_FIELDS, $path);
        $id = $node->id ?? null;
        $this->identifier($id, "$path.id");
        if (isset($seen[$id])) {
            $this->fail("$path.id", 'must be unique within the document');
        }
        $seen[$id] = true;
        if (!in_array($node->type ?? null, self::NODE_TYPES, true)) {
            $this->fail("$path.type", 'is not a native block supported by this example');
        }
        if (property_exists($node, 'tagName') && !in_array($node->tagName, self::TAGS, true)) {
            $this->fail("$path.tagName", 'is not a supported semantic HTML tag');
        }
        foreach (['name' => 500, 'content' => 100000, 'className' => 2048] as $field => $limit) {
            if (property_exists($node, $field)) {
                $this->text($node->$field, "$path.$field", $limit);
            }
        }
        // Text content is rendered as text by Sigil, including ordinary <, >, and & characters.
        if (isset($node->className) && !preg_match('/\A(?:[A-Za-z0-9_-]+(?: +[A-Za-z0-9_-]+)*)?\z/D', $node->className)) {
            $this->fail("$path.className", 'must contain plain class-name tokens');
        }
        foreach (['locked', 'hidden'] as $field) {
            if (property_exists($node, $field) && !is_bool($node->$field)) {
                $this->fail("$path.$field", 'must be boolean');
            }
        }
        if (property_exists($node, 'hiddenOn')) {
            $this->list($node->hiddenOn, "$path.hiddenOn");
            $seenDevices = [];
            foreach ($node->hiddenOn as $device) {
                if (!in_array($device, self::DEVICES, true) || isset($seenDevices[$device])) {
                    $this->fail("$path.hiddenOn", 'must contain distinct supported devices');
                }
                $seenDevices[$device] = true;
            }
        }
        if (property_exists($node, 'contentsSource')) {
            $this->contentsSource($node, "$path.contentsSource");
        }
        $picture = ($node->tagName ?? null) === 'picture';
        if ($picture && ($node->type !== 'section' || ($node->attributes->{'data-mobile-picture'} ?? null) !== 'v1')) {
            $this->fail("$path.attributes", 'must identify a mobile picture');
        }
        if (($node->tagName ?? null) === 'source') {
            $this->responsiveImageSource($node, $path, $inPicture);
        } elseif (property_exists($node, 'attributes')) {
            $this->attributes($node->attributes, "$path.attributes", $node->tagName ?? null);
        }
        if (property_exists($node, 'style')) {
            $this->style($node->style, "$path.style");
        }
        if (property_exists($node, 'responsiveStyles')) {
            $this->object($node->responsiveStyles, "$path.responsiveStyles");
            $this->fields($node->responsiveStyles, ['tablet', 'mobile'], "$path.responsiveStyles");
            foreach ($node->responsiveStyles as $device => $style) {
                $this->style($style, "$path.responsiveStyles.$device");
            }
        }
        if (property_exists($node, 'children')) {
            $this->list($node->children, "$path.children");
            foreach ($node->children as $index => $child) {
                $this->node($child, "$path.children.$index", $depth + 1, $seen, $count, $picture);
            }
        }
    }

    private function contentsSource(object $node, string $path): void
    {
        $source = $node->contentsSource;
        $this->object($source, $path);
        $this->fields($source, ['headingId', 'labels', 'custom', 'fragment', 'indent'], $path);
        $this->identifier($source->headingId ?? null, "$path.headingId");
        $this->object($source->labels ?? null, "$path.labels");
        $this->fields($source->labels, self::DEVICES, "$path.labels");
        if (($node->tagName ?? null) !== 'a' || ! get_object_vars($source->labels)) {
            $this->fail($path, 'requires a link with at least one device label');
        }
        foreach ($source->labels as $device => $label) {
            $this->text($label, "$path.labels.$device", 100000);
        }
        if (property_exists($source, 'custom') && ! is_bool($source->custom)) {
            $this->fail("$path.custom", 'must be boolean');
        }
        if (property_exists($source, 'indent') && (! is_int($source->indent) || $source->indent < 0 || $source->indent > 3)) {
            $this->fail("$path.indent", 'must be a heading indent from 0 to 3');
        }
        if (property_exists($source, 'fragment')) {
            $this->text($source->fragment, "$path.fragment", 2048);
            if (! str_starts_with($source->fragment, '#')) {
                $this->fail("$path.fragment", 'must be a page fragment');
            }
        }
    }

    private function responsiveImageSource(object $node, string $path, bool $inPicture): void
    {
        if ($node->type !== 'section' || ! $inPicture) {
            $this->fail("$path.tagName", 'must be a source inside a responsive picture');
        }
        $attributes = $node->attributes ?? null;
        $this->object($attributes, "$path.attributes");
        $this->fields($attributes, ['data-mobile-image', 'media', 'srcset'], "$path.attributes");
        if (($attributes->{'data-mobile-image'} ?? null) !== 'v1' || ! in_array($attributes->media ?? null, ['(max-width: 480px)', '(max-width: 768px)'], true)) {
            $this->fail("$path.attributes", 'must identify a responsive image breakpoint');
        }
        $src = $attributes->srcset ?? null;
        $this->text($src, "$path.attributes.srcset", 2048);
        if ($src === '' || str_ends_with($src, ',') || preg_match('/[\p{Z}\p{Cc}\x{FEFF}]/u', $src)) {
            $this->fail("$path.attributes.srcset", 'must contain one image URL');
        }
        $this->url($src, "$path.attributes.srcset", false);
    }

    private function attributes(mixed $attributes, string $path, ?string $tag): void
    {
        $this->object($attributes, $path);
        foreach ($attributes as $name => $value) {
            $known = in_array($name, [
                'id', 'class', 'title', 'role', 'alt', 'src', 'href', 'target', 'rel',
                'type', 'width', 'height', 'loading', 'scope', 'tabindex', 'start', 'reversed', 'value',
            ], true);
            if ((!$known && !preg_match('/\A(?:aria|data)-[a-z][a-z0-9-]*\z/D', (string) $name)) || str_starts_with((string) $name, 'data-sigil')) {
                $this->fail("$path.$name", 'is not an allowed HTML attribute');
            }
            $this->text($value, "$path.$name", 2048);
            if ($name === 'src' || $name === 'href') {
                $this->url($value, "$path.$name", $name === 'href');
            }
            if ($name === 'target' && !in_array($value, ['_self', '_blank'], true)) {
                $this->fail("$path.$name", 'must be _self or _blank');
            }
            if ($name === 'type' && $value !== 'button') {
                $this->fail("$path.$name", 'must be button');
            }
            if ($name === 'scope' && ($tag !== 'th' || !in_array($value, ['col', 'row', 'colgroup', 'rowgroup'], true))) {
                $this->fail("$path.$name", 'must be a header scope on a table heading');
            }
            if ($name === 'tabindex' && ($value !== '0' || $tag !== 'div' || ($attributes->{'data-table-block'} ?? null) !== 'v1')) {
                $this->fail("$path.$name", 'must be zero on a scrolling data table block');
            }
            if ($name === 'loading' && !in_array($value, ['lazy', 'eager'], true)) {
                $this->fail("$path.$name", 'must be lazy or eager');
            }
            if (in_array($name, ['width', 'height'], true) && !preg_match('/\A[1-9][0-9]{0,4}\z/D', $value)) {
                $this->fail("$path.$name", 'must be a bounded positive dimension');
            }
            if (($name === 'start' || $name === 'value') && (
                $tag !== ($name === 'start' ? 'ol' : 'li') ||
                !preg_match('/\A[+-]?[0-9]{1,10}\z/D', $value) ||
                (float) $value < -2147483648 || (float) $value > 2147483647
            )) {
                $this->fail("$path.$name", 'must be a signed 32-bit integer on the corresponding list element');
            }
            if ($name === 'reversed' && ($tag !== 'ol' || ($value !== '' && strtolower($value) !== 'reversed'))) {
                $this->fail("$path.$name", 'must be a boolean attribute on an ordered list');
            }
        }
    }

    private function url(string $value, string $path, bool $link): void
    {
        if ($value === '') {
            return;
        }
        if (preg_match('/[\x00-\x20\x7f\\\\<>"\']/', $value) || preg_match('/%(?:0[0-9a-f]|1[0-9a-f]|7f|5c)/i', $value)) {
            $this->fail($path, 'contains unsafe URL characters');
        }
        if (str_starts_with($value, '/') && !str_starts_with($value, '//')) {
            return;
        }
        if ($link && str_starts_with($value, '#')) {
            return;
        }
        if ($link && str_starts_with($value, 'mailto:') && filter_var(substr($value, 7), FILTER_VALIDATE_EMAIL)) {
            return;
        }
        if ($link && preg_match('/\Atel:\+?[0-9][0-9().-]{0,31}\z/D', $value)) {
            return;
        }
        $parts = parse_url($value);
        if (!is_array($parts) || !in_array(strtolower($parts['scheme'] ?? ''), ['http', 'https'], true) || empty($parts['host']) || isset($parts['user']) || isset($parts['pass']) || !filter_var($value, FILTER_VALIDATE_URL)) {
            $this->fail($path, 'must be a safe HTTP(S), root-relative, or supported link URL');
        }
    }

    private function style(mixed $style, string $path): void
    {
        $this->object($style, $path);
        foreach ($style as $property => $value) {
            if (!in_array($property, self::STYLE_PROPERTIES, true)) {
                $this->fail("$path.$property", 'is not a supported CSS property');
            }
            $this->cssValue($value, "$path.$property", $property);
        }
    }

    /**
     * Restricted CSS token grammar: ASCII words/numbers, colors, punctuation and approved
     * mathematical/color/layout functions. No escapes, comments, URLs, variables, declaration
     * delimiters or at-rules. Browser-specific semantic CSS validity is not asserted here.
     */
    private function cssValue(mixed $value, string $path, string $property): void
    {
        $this->text($value, $path, 2048);
        if (trim($value) === '') {
            $this->fail($path, 'must not be an empty CSS value');
        }
        if ($property === 'font-family') {
            $family = '(?:[A-Za-z][A-Za-z0-9 -]*|"[A-Za-z0-9 -]+"|\'[A-Za-z0-9 -]+\')';
            if (!preg_match('/\A'.$family.'(?:\s*,\s*'.$family.')*\z/D', $value)) {
                $this->fail($path, 'must be a list of plain font names');
            }
            return;
        }
        if (!preg_match('/\A[A-Za-z0-9#.,%+*\/() -]+\z/D', $value) || str_contains($value, '/*') || str_contains($value, '*/')) {
            $this->fail($path, 'contains unsupported CSS tokens');
        }
        if ($property === 'background-image' && !preg_match('/\A(?:none|(?:repeating-)?(?:linear|radial)-gradient\(.*\))\z/iD', trim($value))) {
            $this->fail($path, 'must be none or a CSS gradient');
        }
        if ($property === 'grid-auto-flow' && !preg_match('/\A(?:row|column|dense|(?:row|column) +dense|dense +(?:row|column)|initial|inherit|unset|revert(?:-layer)?)\z/iD', trim($value))) {
            $this->fail($path, 'must be a grid auto-placement keyword');
        }
        preg_match_all('/([A-Za-z][A-Za-z0-9-]*)\s*\(/', $value, $functions);
        foreach ($functions[1] as $function) {
            if (!in_array(strtolower($function), self::STYLE_FUNCTIONS, true)) {
                $this->fail($path, 'contains an unsupported CSS function');
            }
        }
        $depth = 0;
        foreach (str_split($value) as $character) {
            if ($character === '(' && ++$depth > 16) {
                $this->fail($path, 'exceeds the CSS nesting limit');
            }
            if ($character === ')' && --$depth < 0) {
                $this->fail($path, 'contains unbalanced CSS parentheses');
            }
        }
        if ($depth !== 0) {
            $this->fail($path, 'contains unbalanced CSS parentheses');
        }
    }

    private function meta(mixed $meta): void
    {
        $this->object($meta, 'doc.meta');
        $this->fields($meta, ['title', 'seoTitle', 'description', 'canonicalUrl', 'shareImageUrl', 'shareImageAlt', 'icon', 'language', 'direction', 'device', 'updatedAt'], 'doc.meta');
        if (property_exists($meta, 'title')) {
            $this->text($meta->title, 'doc.meta.title', 1000);
        }
        foreach (['seoTitle' => 120, 'description' => 320, 'shareImageAlt' => 320] as $field => $limit) {
            if (!property_exists($meta, $field)) {
                continue;
            }
            $value = $meta->{$field};
            $path = 'doc.meta.'.$field;
            $this->text($value, $path, $limit * 4);
            if (mb_strlen($value, 'UTF-8') > $limit || preg_match('/[\x{0080}-\x{009f}]/u', $value)) {
                $this->fail($path, 'must be within the page metadata character limit');
            }
        }
        foreach (['canonicalUrl', 'shareImageUrl'] as $field) {
            if (!property_exists($meta, $field)) {
                continue;
            }
            $value = $meta->{$field};
            $path = 'doc.meta.'.$field;
            $this->text($value, $path, 2048);
            if (!preg_match('~\Ahttps?://[^@/?\#]+(?:[/?]|\z)~iD', $value) || str_contains($value, '#')) {
                $this->fail($path, 'must be an absolute HTTP(S) URL without a fragment');
            }
            $this->url($value, $path, false);
        }
        if (property_exists($meta, 'icon') && ! $this->isPageIcon($meta->icon)) {
            $this->fail('doc.meta.icon', 'must be an embedded 32 by 32 PNG icon');
        }
        if (property_exists($meta, 'language') && !$this->isLanguageTag($meta->language)) {
            $this->fail('doc.meta.language', 'must be a language tag of up to 255 characters');
        }
        if (property_exists($meta, 'direction') && !in_array($meta->direction, ['ltr', 'rtl'], true)) {
            $this->fail('doc.meta.direction', 'must be ltr or rtl');
        }
        if (property_exists($meta, 'device') && !in_array($meta->device, self::DEVICES, true)) {
            $this->fail('doc.meta.device', 'is not a supported device');
        }
        if (property_exists($meta, 'updatedAt')) {
            $this->text($meta->updatedAt, 'doc.meta.updatedAt', 40);
            if (!preg_match('/\A\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)\z/D', $meta->updatedAt)) {
                $this->fail('doc.meta.updatedAt', 'must be an ISO 8601 timestamp');
            }
            try {
                new DateTimeImmutable($meta->updatedAt);
                $errors = DateTimeImmutable::getLastErrors();
            } catch (\Exception) {
                $this->fail('doc.meta.updatedAt', 'must be a valid timestamp');
            }
            if ($errors !== false && ($errors['warning_count'] || $errors['error_count'])) {
                $this->fail('doc.meta.updatedAt', 'must be a valid timestamp');
            }
        }
    }

    private function isPageIcon(mixed $value): bool
    {
        $prefix = 'data:image/png;base64,';
        $maxBytes = 32 * 1024;
        if (! is_string($value) || ! str_starts_with($value, $prefix) || strlen($value) > strlen($prefix) + intdiv($maxBytes + 2, 3) * 4) {
            return false;
        }

        $encoded = substr($value, strlen($prefix));
        $bytes = base64_decode($encoded, true);
        $header = "\x89PNG\r\n\x1a\n".pack('N', 13).'IHDR'.pack('N2', 32, 32);
        if ($bytes === false || strlen($bytes) > $maxBytes || base64_encode($bytes) !== $encoded || ! str_starts_with($bytes, $header)) {
            return false;
        }

        $size = strlen($bytes);
        $hasImage = false;
        for ($offset = 33; $offset + 12 <= $size; $offset = $end) {
            $length = unpack('N', substr($bytes, $offset, 4))[1];
            $type = substr($bytes, $offset + 4, 4);
            $end = $offset + $length + 12;
            if ($end > $size) {
                return false;
            }
            if ($type === 'IDAT' && $length > 0) {
                $hasImage = true;
            }
            if ($type === 'IEND') {
                return $hasImage && $length === 0 && $end === $size;
            }
        }

        return false;
    }

    private function isLanguageTag(mixed $value): bool
    {
        if (!is_string($value) || strlen($value) > 255 || preg_match('/[^a-z0-9-]/i', $value)) {
            return false;
        }
        if (preg_match('/\A(?:en-gb-oed|i-(?:ami|bnn|default|enochian|hak|klingon|lux|mingo|navajo|pwn|tao|tay|tsu)|sgn-(?:be-fr|be-nl|ch-de)|x(?:-[a-z0-9]{1,8})+)\z/i', $value)) {
            return true;
        }
        // Keep the structural validation in step with isPageLanguageTag.
        $syntax = '/\A(?:[a-z]{2,3}(?:-[a-z]{3}){0,3}|[a-z]{4,8})(?:-[a-z]{4})?(?:-(?:[a-z]{2}|\d{3}))?((?:-(?:[a-z0-9]{5,8}|\d[a-z0-9]{3}))*)((?:-[0-9a-wy-z](?:-[a-z0-9]{2,8})+)*)(?:-x(?:-[a-z0-9]{1,8})+)?\z/';
        if (!preg_match($syntax, strtolower($value), $parts)) {
            return false;
        }
        $variants = array_slice(explode('-', $parts[1]), 1);
        $extensions = array_filter(explode('-', $parts[2]), fn (string $part): bool => strlen($part) === 1);

        return count(array_unique($variants)) === count($variants) && count(array_unique($extensions)) === count($extensions);
    }

    /** Stylesheets round-trip as data; this example does not claim that Sigil renders them. */
    private function stylesheets(mixed $stylesheets): void
    {
        $this->list($stylesheets, 'doc.stylesheets');
        $seen = [];
        foreach ($stylesheets as $index => $sheet) {
            $path = "doc.stylesheets.$index";
            $this->object($sheet, $path);
            $this->fields($sheet, ['id', 'rules'], $path);
            $this->identifier($sheet->id ?? null, "$path.id");
            if (isset($seen[$sheet->id])) {
                $this->fail("$path.id", 'must be unique');
            }
            $seen[$sheet->id] = true;
            $this->text($sheet->rules ?? null, "$path.rules", 65536);
            $remaining = trim($sheet->rules);
            while ($remaining !== '') {
                if (!preg_match('/\A([^{}]+)\{([^{}]*)\}\s*/', $remaining, $rule)) {
                    $this->fail("$path.rules", 'must contain flat selector/declaration rules');
                }
                $this->selector(trim($rule[1]), "$path.rules");
                foreach (explode(';', $rule[2]) as $declaration) {
                    if (trim($declaration) === '') {
                        continue;
                    }
                    if (!preg_match('/\A\s*([a-z-]+)\s*:\s*(.*?)\s*\z/sD', $declaration, $parts)) {
                        $this->fail("$path.rules", 'contains an invalid declaration');
                    }
                    $this->style((object) [$parts[1] => $parts[2]], "$path.rules");
                }
                $remaining = substr($remaining, strlen($rule[0]));
            }
        }
    }

    private function selector(string $selector, string $path): void
    {
        $token = '(?:[a-z][a-z0-9-]*|\\*|[.#][A-Za-z_][A-Za-z0-9_-]*)';
        $compound = $token.'(?:[.#][A-Za-z_][A-Za-z0-9_-]*|:(?:hover|focus|focus-visible|active|first-child|last-child))*';
        foreach (explode(',', $selector) as $part) {
            if (!preg_match('/\A'.$compound.'(?:\s+(?:[>+~]\s*)?'.$compound.'|\s*[>+~]\s*'.$compound.')*\z/D', trim($part))) {
                $this->fail($path, 'contains an unsupported CSS selector');
            }
        }
    }

    private function object(mixed $value, string $path): void
    {
        if (!$value instanceof stdClass) {
            $this->fail($path, 'must be a JSON object (not an array)');
        }
    }

    private function list(mixed $value, string $path): void
    {
        if (!is_array($value) || !array_is_list($value)) {
            $this->fail($path, 'must be a JSON list');
        }
    }

    /** @param list<string> $allowed */
    private function fields(stdClass $value, array $allowed, string $path): void
    {
        foreach (array_keys(get_object_vars($value)) as $field) {
            if (!in_array($field, $allowed, true)) {
                $this->fail("$path.$field", 'is not supported by this example');
            }
        }
    }

    private function identifier(mixed $value, string $path): void
    {
        if (!is_string($value) || !preg_match('/\A[A-Za-z0-9][A-Za-z0-9_-]{0,127}\z/D', $value)) {
            $this->fail($path, 'must be a non-empty plain identifier of at most 128 bytes');
        }
    }

    private function text(mixed $value, string $path, int $maxBytes): void
    {
        if (!is_string($value) || strlen($value) > $maxBytes || preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/', $value)) {
            $this->fail($path, 'must be bounded text without control characters');
        }
    }

    private function fail(string $path, string $message): never
    {
        throw ValidationException::withMessages([$path => $message]);
    }
}
