import supertest from "supertest";
import { prismaMock } from "./prismaMock.js";
import { makeSession } from "./testData.js";

// Works like Supertest's request(app), but every request comes from a signed-in user
// (USER_ID in testData.js) and from our own website.
export default function request(app) {
  prismaMock.session.findUnique.mockResolvedValue(makeSession());

  return supertest
    .agent(app)
    .set("Cookie", "taskflow_session=test-token")
    .set("X-TaskFlow-Request", "1");
}
