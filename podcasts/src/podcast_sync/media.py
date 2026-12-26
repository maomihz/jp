from __future__ import annotations

import os
import shutil
import tempfile
from pathlib import Path

from mutagen import MutagenError
from mutagen.id3 import (
    APIC,
    COMM,
    ID3,
    PictureType,
    TALB,
    TCON,
    TDRC,
    TIT2,
    TLAN,
    TPE1,
    TPE2,
    TPOS,
    TRCK,
    TXXX,
    WOAR,
    Encoding,
)
from mutagen.mp3 import MP3
from mutagen.mp4 import MP4, MP4Cover

from podcast_sync.models import EpisodeRecord, PodcastConfig


def embed_mp3_metadata(
    file_path: Path,
    config: PodcastConfig,
    episode: EpisodeRecord,
    cover_bytes: bytes,
    cover_mime: str,
) -> None:
    tags = ID3()
    tags.add(TIT2(encoding=Encoding.UTF8, text=episode.title))
    tags.add(TPE1(encoding=Encoding.UTF8, text=config.artist))
    tags.add(TPE2(encoding=Encoding.UTF8, text=config.artist))
    tags.add(TALB(encoding=Encoding.UTF8, text=config.album_title))
    tags.add(TRCK(encoding=Encoding.UTF8, text=str(episode.track_number)))
    tags.add(TPOS(encoding=Encoding.UTF8, text="1/1"))
    tags.add(TDRC(encoding=Encoding.UTF8, text=episode.pub_date))
    tags.add(TCON(encoding=Encoding.UTF8, text=config.genre))
    tags.add(TLAN(encoding=Encoding.UTF8, text=config.language))
    if episode.description:
        tags.add(
            COMM(
                encoding=Encoding.UTF8,
                lang=config.language,
                desc="",
                text=episode.description,
            )
        )
    tags.add(
        APIC(
            encoding=Encoding.UTF8,
            mime=cover_mime,
            type=PictureType.COVER_FRONT,
            desc="Cover",
            data=cover_bytes,
        )
    )
    tags.add(TXXX(encoding=Encoding.UTF8, desc="PODCAST_GUID", text=episode.guid))
    if episode.link.isascii() and episode.link:
        tags.add(WOAR(url=episode.link))
    tags.save(file_path, v1=0, v2_version=4)


def embed_m4a_metadata(
    file_path: Path,
    config: PodcastConfig,
    episode: EpisodeRecord,
    cover_bytes: bytes,
    cover_mime: str,
) -> None:
    audio = MP4(file_path)
    audio.clear()
    audio["\xa9nam"] = [episode.title]
    audio["\xa9ART"] = [config.artist]
    audio["aART"] = [config.artist]
    audio["\xa9alb"] = [config.album_title]
    audio["trkn"] = [(episode.track_number, 0)]
    audio["disk"] = [(1, 1)]
    audio["\xa9day"] = [episode.pub_date]
    audio["\xa9gen"] = [config.genre]
    audio["pcst"] = True
    if episode.description:
        audio["\xa9cmt"] = [episode.description]
        audio["ldes"] = [episode.description]
    image_format = (
        MP4Cover.FORMAT_PNG
        if cover_mime == "image/png"
        else MP4Cover.FORMAT_JPEG
    )
    audio["covr"] = [MP4Cover(cover_bytes, imageformat=image_format)]
    audio["----:com.apple.iTunes:LANGUAGE"] = [config.language.encode("utf-8")]
    audio["----:com.apple.iTunes:PODCAST_GUID"] = [episode.guid.encode("utf-8")]
    if episode.link:
        audio["----:com.apple.iTunes:PODCAST_URL"] = [episode.link.encode("utf-8")]
    audio.save()


def embed_episode_metadata(
    file_path: Path,
    config: PodcastConfig,
    episode: EpisodeRecord,
    cover_bytes: bytes,
    cover_mime: str,
) -> None:
    if episode.extension not in {".mp3", ".m4a"}:
        raise ValueError(f"Unsupported extension: {episode.extension}")

    tmp_path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="wb",
            dir=file_path.parent,
            prefix=f".{file_path.name}.",
            suffix=f"{episode.extension}.tmp",
            delete=False,
        ) as handle:
            tmp_path = Path(handle.name)
        shutil.copy2(file_path, tmp_path)

        if episode.extension == ".mp3":
            embed_mp3_metadata(tmp_path, config, episode, cover_bytes, cover_mime)
        else:
            embed_m4a_metadata(tmp_path, config, episode, cover_bytes, cover_mime)

        os.replace(tmp_path, file_path)
        tmp_path = None
    finally:
        if tmp_path is not None and tmp_path.exists():
            tmp_path.unlink(missing_ok=True)


def verify_single_episode_file(
    file_path: Path, config: PodcastConfig, episode: EpisodeRecord
) -> list[str]:
    try:
        if episode.extension == ".mp3":
            audio = MP3(file_path)
            tags = audio.tags
            if tags is None:
                return ["missing ID3 tags"]
            apics = tags.getall("APIC")
            cover_ok = (
                len(apics) == 1
                and apics[0].type == PictureType.COVER_FRONT
                and apics[0].mime in {"image/jpeg", "image/png"}
                and len(apics[0].data) > 0
            )
            comm_frame = tags.get(f"COMM::{config.language}")
            description_ok = (
                (str(comm_frame) == episode.description)
                if episode.description
                else (len(tags.getall("COMM")) == 0)
            )
            woar_urls = [frame.url for frame in tags.getall("WOAR")]
            url_ok = (
                (woar_urls == [episode.link])
                if (episode.link and episode.link.isascii())
                else (len(woar_urls) == 0)
            )
            checks = {
                "id3_version": tags.version == (2, 4, 0),
                "title": str(tags.get("TIT2", "")) == episode.title,
                "artist": str(tags.get("TPE1", "")) == config.artist,
                "album_artist": str(tags.get("TPE2", "")) == config.artist,
                "album": str(tags.get("TALB", "")) == config.album_title,
                "track": str(tags.get("TRCK", "")) == str(episode.track_number),
                "disc": str(tags.get("TPOS", "")) == "1/1",
                "date": str(tags.get("TDRC", "")) == episode.pub_date,
                "genre": str(tags.get("TCON", "")) == config.genre,
                "language": str(tags.get("TLAN", "")) == config.language,
                "description": description_ok,
                "cover": cover_ok,
                "guid": str(tags.get("TXXX:PODCAST_GUID", "")) == episode.guid,
                "url": url_ok,
            }
        elif episode.extension == ".m4a":
            audio_mp4 = MP4(file_path)
            tags_mp4 = audio_mp4.tags or {}
            covers = tags_mp4.get("covr", [])
            cover_ok = len(covers) == 1 and len(covers[0]) > 0
            description_ok = (
                (
                    tags_mp4.get("\xa9cmt") == [episode.description]
                    and tags_mp4.get("ldes") == [episode.description]
                )
                if episode.description
                else ("\xa9cmt" not in tags_mp4 and "ldes" not in tags_mp4)
            )
            url_ok = (
                (
                    tags_mp4.get("----:com.apple.iTunes:PODCAST_URL")
                    == [episode.link.encode("utf-8")]
                )
                if episode.link
                else ("----:com.apple.iTunes:PODCAST_URL" not in tags_mp4)
            )
            checks = {
                "title": tags_mp4.get("\xa9nam") == [episode.title],
                "artist": tags_mp4.get("\xa9ART") == [config.artist],
                "album_artist": tags_mp4.get("aART") == [config.artist],
                "album": tags_mp4.get("\xa9alb") == [config.album_title],
                "track": tags_mp4.get("trkn") == [(episode.track_number, 0)],
                "disc": tags_mp4.get("disk") == [(1, 1)],
                "date": tags_mp4.get("\xa9day") == [episode.pub_date],
                "genre": tags_mp4.get("\xa9gen") == [config.genre],
                "podcast": tags_mp4.get("pcst") is True,
                "description": description_ok,
                "cover": cover_ok,
                "language": tags_mp4.get("----:com.apple.iTunes:LANGUAGE")
                == [config.language.encode("utf-8")],
                "guid": tags_mp4.get("----:com.apple.iTunes:PODCAST_GUID")
                == [episode.guid.encode("utf-8")],
                "url": url_ok,
            }
        else:
            return [f"unsupported extension ({episode.extension})"]
    except MutagenError as exc:
        return [f"unreadable container ({exc})"]

    return [field for field, ok in checks.items() if not ok]
