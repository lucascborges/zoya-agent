import { fireEvent, render } from "@solidjs/testing-library";
import type { TeamPresenceMember } from "@zoya/contracts/ipc";
import { describe, expect, it } from "vitest";
import { TeamPersonAvatar } from "./TeamPersonAvatar";

const member: TeamPresenceMember = {
  id: "member-1",
  username: "alice@example.com",
  email: "alice@example.com",
  name: "Alice",
  avatarUrl: "https://api.zoya.com.ai/v1/avatars/member-1?v=image-1",
  role: "member",
  createdAt: "2026-08-19T08:00:00.000Z",
  disabled: false,
  online: true,
  typingBotId: null,
};

describe("TeamPersonAvatar", () => {
  it("shows the synchronized account avatar", () => {
    const view = render(() => <TeamPersonAvatar member={member} />);

    expect(view.container.querySelector("img")).toHaveAttribute("src", member.avatarUrl);
    expect(view.container.querySelector(".person-avatar")).toHaveClass("online");
  });

  it("uses a version 2 Blobatar when the image cannot load", async () => {
    const view = render(() => <TeamPersonAvatar member={member} />);

    const image = view.container.querySelector("img");
    if (!(image instanceof HTMLImageElement)) throw new Error("Avatar image is missing.");
    await fireEvent.error(image);

    expect(view.container.querySelector("img")).toBeNull();
    expect(view.container.querySelector(".person-avatar-generated > svg")).not.toBeNull();
  });
});
