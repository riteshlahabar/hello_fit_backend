import { Injectable } from '@nestjs/common';
import type { AdminActor } from './admin-catalog.support';
import { AdminCategoryService } from './admin-category.service';
import { AdminServiceReviewService } from './admin-service-review.service';
import type {
  CreateCategoryDto,
  ListCatalogQueryDto,
  ListServicesQueryDto,
  SetServiceVisibilityDto,
  UpdateCategoryDto,
} from './dto/admin-catalog.dto';

export { slugify, type AdminActor } from './admin-catalog.support';

/**
 * Category and service management (PDF 6.5).
 *
 * Deliberately asymmetric, because the PDF is: the admin **owns categories**
 * (create, edit, describe, activate) but only **reviews services** and
 * controls their visibility. 4.5 gives the provider its service's name,
 * description and pricing, so there is no admin edit or create for a service
 * here — adding one would be inventing authority the PDF does not grant.
 *
 * There is no delete either. 6.5 lists create, edit, activate and deactivate;
 * it never mentions deleting a category, and a category with services and
 * historical bookings behind it should be deactivated, not removed.
 */
@Injectable()
export class AdminCatalogService {
  constructor(
    private readonly categories: AdminCategoryService,
    private readonly services: AdminServiceReviewService,
  ) {}

  // ------------------------------------------------------------- categories

  listCategories(query: ListCatalogQueryDto) {
    return this.categories.listCategories(query);
  }

  createCategory(dto: CreateCategoryDto, actor: AdminActor) {
    return this.categories.createCategory(dto, actor);
  }

  updateCategory(id: string, dto: UpdateCategoryDto, actor: AdminActor) {
    return this.categories.updateCategory(id, dto, actor);
  }

  // --------------------------------------------------------------- services

  listServices(query: ListServicesQueryDto) {
    return this.services.listServices(query);
  }

  setServiceVisibility(
    id: string,
    dto: SetServiceVisibilityDto,
    actor: AdminActor,
  ) {
    return this.services.setServiceVisibility(id, dto, actor);
  }
}
