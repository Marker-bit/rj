import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { fetchAllowedImageDataUrl } from "@/lib/image-url";
import { publicUserSelect } from "@/lib/user-select";

export async function GET(
  _req: NextRequest,
  props: { params: Promise<{ username: string }> },
) {
  const params = await props.params;
  const { username } = params;

  const user = await db.user.findUnique({
    where: {
      username,
    },
    select: publicUserSelect,
  });

  if (!user) {
    return new Response(null, { status: 404 });
  }

  const safeAvatarDataUrl = user.avatarUrl
    ? await fetchAllowedImageDataUrl(user.avatarUrl)
    : null;
  const initials =
    `${user.firstName?.trim()[0] ?? ""}${user.lastName?.trim()[0] ?? ""}` ||
    user.username.slice(0, 2);

  return new ImageResponse(
    <div
      style={{
        display: "flex",
        fontSize: 60,
        color: "black",
        background: "#f6f6f6",
        width: "100%",
        height: "100%",
        paddingTop: 50,
        flexDirection: "column",
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      <div style={{ opacity: 0.5, fontSize: 40, marginBottom: 20 }}>
        Читательский дневник
      </div>
      {safeAvatarDataUrl ? (
        /* oxlint-disable-next-line eslint-plugin-next(no-img-element) */
        <img
          alt="Avatar"
          width="256"
          height="256"
          src={safeAvatarDataUrl}
          style={{
            borderRadius: 128,
          }}
        />
      ) : (
        <div
          style={{
            display: "flex",
            width: 256,
            height: 256,
            borderRadius: 128,
            background: "#e5e5e5",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 96,
            fontWeight: 700,
            textTransform: "uppercase",
          }}
        >
          {initials}
        </div>
      )}
      <span>@{user.username}</span>
      <span style={{ opacity: 0.5, fontSize: 40 }}>
        {user.firstName} {user.lastName}
      </span>
    </div>,
    {
      width: 1200,
      height: 630,
    },
  );
}
