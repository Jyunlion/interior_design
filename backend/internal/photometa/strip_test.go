package photometa

import (
	"bytes"
	"encoding/binary"
	"errors"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"strings"
	"testing"
	"testing/iotest"
	"time"

	_ "golang.org/x/image/webp"

	"github.com/Jyunlion/interior_design/backend/internal/photometa/photometatest"
)

func stripped(t *testing.T, data []byte) []byte {
	t.Helper()
	var out bytes.Buffer
	if err := Strip(&out, bytes.NewReader(data)); err != nil {
		t.Fatalf("strip: %v", err)
	}
	return out.Bytes()
}

func assertSamePixels(t *testing.T, before, after []byte) {
	t.Helper()
	want, _, err := image.Decode(bytes.NewReader(before))
	if err != nil {
		t.Fatalf("decode the original: %v", err)
	}
	got, _, err := image.Decode(bytes.NewReader(after))
	if err != nil {
		t.Fatalf("decode the stripped photo: %v", err)
	}
	if got.Bounds() != want.Bounds() {
		t.Fatalf("size = %v, want %v", got.Bounds(), want.Bounds())
	}
	for y := range want.Bounds().Dy() {
		for x := range want.Bounds().Dx() {
			if got.At(x, y) != want.At(x, y) {
				t.Fatalf("pixel %d,%d = %v, want %v", x, y, got.At(x, y), want.At(x, y))
			}
		}
	}
}

func TestStripRemovesMetadataAndKeepsThePicture(t *testing.T) {
	for _, sample := range photometatest.Samples() {
		t.Run(sample.ContentType, func(t *testing.T) {
			clean := stripped(t, sample.Data)
			for _, secret := range []string{photometatest.Place, "xmpmeta", "8BIM", "MPF", "rgb", "Comment", "tIME"} {
				if bytes.Contains(clean, []byte(secret)) {
					t.Errorf("still contains %q", secret)
				}
			}
			if sample.ContentType != "image/heic" {
				assertSamePixels(t, sample.Data, clean)
			}
			if sample.ContentType != "image/png" && !bytes.Contains(clean, []byte(photometatest.Profile)) {
				t.Error("lost the colour profile")
			}
			if again := stripped(t, clean); !bytes.Equal(again, clean) {
				t.Error("stripping a clean photo changes it")
			}
			var slowly bytes.Buffer
			if err := Strip(&slowly, iotest.OneByteReader(bytes.NewReader(sample.Data))); err != nil || !bytes.Equal(slowly.Bytes(), clean) {
				t.Errorf("reading byte by byte differs: %v", err)
			}
		})
	}
}

func TestStripKeepsOnlyTheOrientation(t *testing.T) {
	tag := orientationTIFF(photometatest.Orientation)
	for _, sample := range photometatest.Samples()[:3] {
		if clean := stripped(t, sample.Data); bytes.Count(clean, tag) != 1 {
			t.Errorf("%s: want exactly one minimal orientation", sample.ContentType)
		}
	}
	if Orientation(tag) != photometatest.Orientation || Orientation(orientationTIFF(upright)) != upright {
		t.Error("the minimal orientation cannot be read back")
	}
	plain := photometatest.PlainJPEG(30, 20)
	upright := stripped(t, photometatest.WithJPEGMetadata(plain, 1))
	if bytes.Contains(upright, exifHeader) {
		t.Error("an upright photo needs no orientation")
	}
}

func TestStripKeepingTheTimeKeepsOnlyTheTimeAndTheOrientation(t *testing.T) {
	const at, zone = "2026:12:09 10:20:30", "+08:00"
	exif := photometatest.EXIFTakenAt(at, zone)
	plainPNG := photometatest.PlainPNG(20, 10)
	webp := bytes.Join([][]byte{[]byte("WEBP"), photometatest.WebPChunk("VP8 ", "pixels"), photometatest.WebPChunk("EXIF", string(exif))}, nil)
	for kind, photo := range map[string][]byte{
		"jpeg": photometatest.JPEGTakenAt(at, zone),
		"png":  bytes.Join([][]byte{plainPNG[:33], photometatest.PNGChunk("eXIf", string(exif)), plainPNG[33:]}, nil),
		"webp": append(binary.LittleEndian.AppendUint32([]byte("RIFF"), uint32(len(webp))), webp...), //nolint:gosec
	} {
		t.Run(kind, func(t *testing.T) {
			var kept, again bytes.Buffer
			if err := StripKeepingTime(&kept, bytes.NewReader(photo)); err != nil {
				t.Fatal(err)
			}
			tag := takenAtTIFF(photometatest.Orientation, at, zone)
			if bytes.Contains(kept.Bytes(), []byte(photometatest.Place)) || bytes.Count(kept.Bytes(), tag) != 1 {
				t.Fatalf("kept %q", kept.Bytes())
			}
			if gotAt, gotZone := takenAt(tag); gotAt != at || gotZone != zone || Orientation(tag) != photometatest.Orientation {
				t.Errorf("read back %q %q %d", gotAt, gotZone, Orientation(tag))
			}
			if err := StripKeepingTime(&again, bytes.NewReader(kept.Bytes())); err != nil || !bytes.Equal(again.Bytes(), kept.Bytes()) {
				t.Errorf("a kept photo is not stable: %v", err)
			}
			if shared := stripped(t, photo); bytes.Contains(shared, []byte(at)) {
				t.Error("a shared photo tells when it was taken")
			}
		})
	}
}

func TestStripKeepingTheTimeDropsATimeThatIsNotOne(t *testing.T) {
	for _, at := range []string{"GPS 25.0330N 121.56", "0000:00:00 00:00:00", "2026:12:09"} {
		var kept bytes.Buffer
		if err := StripKeepingTime(&kept, bytes.NewReader(photometatest.JPEGTakenAt(at, "home!!"))); err != nil {
			t.Fatal(err)
		}
		if bytes.Contains(kept.Bytes(), []byte(at)) || bytes.Contains(kept.Bytes(), []byte("home!!")) {
			t.Errorf("kept %q", at)
		}
	}
}

func TestStripLeavesACleanPhotoAsItIs(t *testing.T) {
	plain := photometatest.PlainJPEG(300, 200)
	if clean := stripped(t, plain); !bytes.Equal(clean, plain) {
		t.Errorf("%d bytes became %d", len(plain), len(clean))
	}
}

func TestStripKeepsTheRestOfAHEICFileInPlace(t *testing.T) {
	data := photometatest.HEIC()
	clean := stripped(t, data)
	if len(clean) != len(data) {
		t.Fatalf("size = %d, want %d: item offsets would break", len(clean), len(data))
	}
	if !bytes.Contains(clean, []byte("compressed pixels")) || !bytes.Contains(clean, blankHEICExif) {
		t.Error("the picture or the empty EXIF item is missing")
	}
}

func TestStripHandlesMetadataBetweenJPEGScans(t *testing.T) {
	scan := photometatest.JPEGSegment(0xDA, "\x01\x01\x00\x00\x3f\x00")
	data := bytes.Join([][]byte{
		[]byte("\xff\xd8"),
		photometatest.JPEGSegment(0xC2, "frame"),
		scan, []byte("one\xff\x00\xff\xd0two"),
		photometatest.JPEGSegment(0xFE, photometatest.Place), []byte("\xff\xff"),
		photometatest.JPEGSegment(0xC4, "tables"),
		scan, []byte("three\xff\xd9"),
	}, nil)
	want := bytes.Join([][]byte{
		[]byte("\xff\xd8"),
		photometatest.JPEGSegment(0xC2, "frame"),
		scan, []byte("one\xff\x00\xff\xd0two"),
		photometatest.JPEGSegment(0xC4, "tables"),
		scan, []byte("three\xff\xd9"),
	}, nil)
	if got := stripped(t, data); !bytes.Equal(got, want) {
		t.Errorf("got %q\nwant %q", got, want)
	}
}

func TestStripKeepsTheAdobeColourTransform(t *testing.T) {
	plain := photometatest.PlainJPEG(20, 20)
	adobe := photometatest.JPEGSegment(0xEE, "Adobe\x00\x64\x00\x00\x00\x00\x01")
	withAdobe := bytes.Join([][]byte{plain[:2], adobe, plain[2:]}, nil)
	if got := stripped(t, withAdobe); !bytes.Equal(got, withAdobe) {
		t.Error("the Adobe segment decides how colours are decoded and must stay")
	}
}

func TestStripRefusesPhotosItCannotRead(t *testing.T) {
	heic := photometatest.HEIC()
	outOfOrder := bytes.Join([][]byte{heic[:24], photometatest.ISOBox("mdat", []byte(photometatest.Place)), heic[24:]}, nil)
	for name, data := range map[string][]byte{
		"empty":                    nil,
		"text":                     []byte("hello, this is no picture"),
		"fake jpeg":                []byte("\xff\xd8\xff " + photometatest.Place),
		"jpeg without picture":     append([]byte("\xff\xd8"), photometatest.JPEGSegment(0xFE, photometatest.Place)...),
		"jpeg with a short length": []byte("\xff\xd8\xff\xe1\x00\x01" + photometatest.Place),
		"fake png":                 []byte("\x89PNG\r\n\x1a\n" + photometatest.Place),
		"png without picture":      append([]byte("\x89PNG\r\n\x1a\n"), photometatest.PNGChunk("tEXt", photometatest.Place)...),
		"fake webp":                []byte("RIFF0000WEBP " + photometatest.Place),
		"empty webp":               []byte("RIFF\x00\x00\x00\x00WEBP"),
		"fake heic":                []byte("\x00\x00\x00\x18ftypheic" + photometatest.Place),
		"heic data before index":   outOfOrder,
		"heic without index":       append(bytes.Clone(heic[:24]), photometatest.ISOBox("moov", []byte(photometatest.Place))...),
	} {
		var out bytes.Buffer
		if err := Strip(&out, bytes.NewReader(data)); !errors.Is(err, ErrUnreadable) || out.Len() != 0 {
			t.Errorf("%s: error %v after %d bytes, want none written and ErrUnreadable", name, err, out.Len())
		}
	}
}

func TestStripCutsABrokenPhotoWithoutLeaking(t *testing.T) {
	for _, sample := range photometatest.Samples() {
		for length := range sample.Data {
			var out bytes.Buffer
			err := Strip(&out, bytes.NewReader(sample.Data[:length]))
			if err != nil && (!errors.Is(err, ErrUnreadable) || out.Len() != 0) {
				t.Fatalf("%s cut at %d: %v after %d bytes", sample.ContentType, length, err, out.Len())
			}
			if bytes.Contains(out.Bytes(), []byte(photometatest.Place[:8])) {
				t.Fatalf("%s cut at %d leaks", sample.ContentType, length)
			}
		}
	}
}

func TestStripReportsStorageAndClientFailures(t *testing.T) {
	failure := errors.New("connection lost")
	for _, sample := range photometatest.Samples() {
		half := bytes.NewReader(sample.Data[:len(sample.Data)/2])
		if err := Strip(io.Discard, io.MultiReader(half, iotest.ErrReader(failure))); !errors.Is(err, failure) {
			t.Errorf("%s: storage failure = %v", sample.ContentType, err)
		}
		reader, writer := io.Pipe()
		_ = reader.CloseWithError(failure)
		if err := Strip(writer, bytes.NewReader(sample.Data)); !errors.Is(err, failure) {
			t.Errorf("%s: client failure = %v", sample.ContentType, err)
		}
	}
}

func TestOrientationOfBrokenTIFF(t *testing.T) {
	for _, tiff := range []string{"", "MM\x00\x2a", "XX\x00\x2a\x00\x00\x00\x08", "MM\x00\x2a\xff\xff\xff\xff", "MM\x00\x2a\x00\x00\x00\x08\xff\xff", "MM\x00\x2a\x00\x00\x00\x08\x00\x01\x01\x12\x00\x03\x00\x00\x00\x01\x00\x09\x00\x00"} {
		if got := Orientation([]byte(tiff)); got != upright {
			t.Errorf("orientation of %q = %d", tiff, got)
		}
	}
}

func TestStripDoesNotCountEmptyHEICExtents(t *testing.T) {
	picture := photometatest.ISOBox("iinf", make([]byte, 6), photometatest.ISOBox("infe", []byte("\x02\x00\x00\x00\x00\x01\x00\x00hvc1\x00")))
	places := append([]byte("\x00\x00\x00\x00\x00\x00\xff\xff"), bytes.Repeat([]byte("\x00\x01\x00\x00\xff\xff"), 0xffff)...)
	meta := photometatest.ISOBox("meta", make([]byte, 4), picture, photometatest.ISOBox("iloc", places))
	data := bytes.Join([][]byte{photometatest.ISOBox("ftyp", []byte("heic\x00\x00\x00\x00")), meta, photometatest.ISOBox("mdat", []byte("pixels"))}, nil)
	started := time.Now()
	stripped(t, data)
	if took := time.Since(started); took > time.Second {
		t.Errorf("65535 empty places took %v", took)
	}
}

func FuzzStrip(f *testing.F) {
	for _, sample := range photometatest.Samples() {
		f.Add(sample.Data)
	}
	f.Fuzz(func(t *testing.T, data []byte) {
		var once, twice bytes.Buffer
		if err := Strip(&once, bytes.NewReader(data)); err != nil {
			if !errors.Is(err, ErrUnreadable) || once.Len() != 0 {
				t.Fatalf("%v after %d bytes", err, once.Len())
			}
			return
		}
		if once.Len() > len(data)+64 {
			t.Fatalf("%d bytes grew to %d", len(data), once.Len())
		}
		if _, format, err := image.DecodeConfig(bytes.NewReader(data)); err != nil || format == "" {
			return
		}
		if err := Strip(&twice, bytes.NewReader(once.Bytes())); err != nil || !bytes.Equal(once.Bytes(), twice.Bytes()) {
			t.Fatalf("a stripped photo is not stable: %v", err)
		}
	})
}

func BenchmarkStripFiveMegabyteJPEG(b *testing.B) {
	plain := photometatest.PlainJPEG(60, 40)
	scanEnd := len(plain) - 2
	scan := plain[bytes.Index(plain, []byte("\xff\xda"))+14 : scanEnd]
	repeats := (5<<20 - len(plain)) / len(scan)
	large := bytes.Join([][]byte{plain[:scanEnd], bytes.Repeat(scan, repeats), plain[scanEnd:]}, nil)
	data := photometatest.WithJPEGMetadata(large, photometatest.Orientation)
	b.SetBytes(int64(len(data)))
	b.ReportAllocs()
	for b.Loop() {
		if err := Strip(io.Discard, bytes.NewReader(data)); err != nil {
			b.Fatal(err)
		}
	}
}

func TestStripIgnoresWrongHEICItemTables(t *testing.T) {
	data := string(photometatest.HEIC())
	for name, broken := range map[string]string{
		"too many items":    strings.Replace(data, "iloc\x01\x00\x00\x00\x44\x00\x00\x03", "iloc\x01\x00\x00\x00\x44\x00\xff\xff", 1),
		"unknown version":   strings.Replace(data, "iloc\x01", "iloc\x09", 1),
		"no picture listed": strings.Replace(data, "hvc1", "none", 1),
		"huge box":          strings.Replace(data, string(binary.BigEndian.AppendUint32(nil, 30))+"idat", "\xff\xff\xff\xffidat", 1),
	} {
		if broken == data {
			t.Fatalf("%s: nothing replaced", name)
		}
		if err := Strip(io.Discard, strings.NewReader(broken)); !errors.Is(err, ErrUnreadable) {
			t.Errorf("%s: %v", name, err)
		}
	}
}
