import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import { parse } from "yaml";

type ContractSchema = Record<string, unknown>;
type ContractResponse = {
  $ref?: string;
  headers?: Record<string, { required?: boolean; $ref?: string; schema?: ContractSchema }>;
  content?: Record<string, { schema: ContractSchema }>;
};
type Spec = {
  paths: Record<string, Record<string, { responses: Record<string, ContractResponse> }>>;
  components: { responses: Record<string, ContractResponse>; headers: NonNullable<ContractResponse["headers"]> };
};

const contract: Spec = parse(readFileSync("docs/backend/api-contract.yaml", "utf8"));
const uri = "https://yudisium.test/spec";
const ajv = addFormats(new Ajv2020({ strict: false, allErrors: true }));
ajv.addSchema(contract, uri, undefined, false);

export async function assertContract(path: string, method: string, response: Response) {
  const status = String(response.status);
  const entry = contract.paths[path]?.[method.toLowerCase()]?.responses[status];
  assert.ok(entry, `${method} ${path} unexpected status ${status}`);
  const registered = entry.$ref ? contract.components.responses[entry.$ref.split("/").at(-1)!] : entry;
  assert.ok(registered);
  assert.equal(response.headers.get("cache-control"), "no-store");
  for (const [name, header] of Object.entries(registered.headers ?? {})) {
    const definition = header.$ref ? contract.components.headers[header.$ref.split("/").at(-1)!] : header;
    if (definition.required) assert.ok(response.headers.get(name), "Missing " + name);
    if (definition.schema?.const) assert.equal(response.headers.get(name), definition.schema.const);
  }
  if (registered.content?.["application/json"]) {
    const ref = entry.$ref ?? "#/paths/" + path.replaceAll("/", "~1") + "/" + method.toLowerCase() + "/responses/" + status;
    const validate = ajv.compile({ $ref: uri + ref + "/content/application~1json/schema" });
    assert.ok(validate(await response.clone().json()), JSON.stringify(validate.errors));
  } else {
    assert.equal(await response.clone().text(), "");
  }
}
