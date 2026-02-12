import { createdAt } from "./createdAt";
import { standardId } from "./standardId";
import { updatedAt } from "./updatedAt";

export const baseColumns = {
  id: standardId(),
  createdAt,
  updatedAt,
};
