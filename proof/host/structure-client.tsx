import { conformancePage } from "@arnilo/liveframe/conformance/react";
import { capabilities, manifest } from "../../src/__tests__/fixtures/conformance/index.ts";
import { conformanceOptions } from "../tests/fixtures/renderer.ts";

// The scenarios' own capabilities and manifest: the comparison draws every scenario as the host does.
conformancePage({ ...conformanceOptions, capabilities, manifest });
