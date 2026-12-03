import { generateReactHelpers, generateUploadButton } from "@uploadthing/react";

import type { OurFileRouter } from "@/app/(app)/api/uploadthing/core";

export const { useUploadThing } = generateReactHelpers<OurFileRouter>();

export const UploadButton = generateUploadButton<OurFileRouter>();
