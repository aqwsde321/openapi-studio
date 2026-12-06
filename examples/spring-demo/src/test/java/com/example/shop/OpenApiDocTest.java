package com.example.shop;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/** The demo exists to show every Swagger feature in the Studio, so the generated spec must keep using them. */
@SpringBootTest
@AutoConfigureMockMvc
class OpenApiDocTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;

    JsonNode spec() throws Exception {
        return json.readTree(mvc.perform(get("/v3/api-docs")).andReturn().getResponse().getContentAsString());
    }

    @Test void hasManyControllersAndOperations() throws Exception {
        JsonNode spec = spec();
        List<String> tags = new ArrayList<>();
        spec.get("tags").forEach(t -> tags.add(t.get("name").asText()));
        assertTrue(tags.size() >= 7, tags.toString());
        int operations = 0;
        for (JsonNode path : spec.get("paths")) operations += path.size();
        assertTrue(operations >= 38, "operations " + operations);
    }

    @Test void everyControllerTagExplainsItsLogicWithAMermaidDiagram() throws Exception {
        for (JsonNode tag : spec().get("tags")) {
            String description = tag.get("description").asText();
            assertTrue(description.contains("```mermaid"), tag.get("name").asText() + " has no diagram");
            assertTrue(description.contains("sequenceDiagram") || description.contains("stateDiagram"), tag.get("name").asText() + " needs a sequence or state diagram");
        }
    }

    @Test void usesTheSwaggerFeaturesTheStudioRenders() throws Exception {
        JsonNode spec = spec();
        assertEquals("bearer", spec.at("/components/securitySchemes/bearerAuth/scheme").asText());
        assertTrue(spec.get("servers").size() >= 2, "several servers");
        assertFalse(spec.at("/components/schemas/OrderRequest/properties/payment/oneOf").isMissingNode(), "polymorphic payment");
        assertFalse(spec.at("/paths/~1api~1files/post/requestBody/content/multipart~1form-data").isMissingNode(), "multipart upload");
        assertFalse(spec.at("/paths/~1api~1products~1export/get/responses/200/content/text~1csv").isMissingNode(), "non-JSON response");
        assertTrue(spec.at("/paths/~1api~1customers~1search/get/deprecated").asBoolean(), "deprecated operation");
        assertFalse(spec.at("/paths/~1api~1system~1headers/get/parameters").findValuesAsText("in").stream().noneMatch("header"::equals), "header parameter");
        assertTrue(spec.at("/paths/~1api~1system~1headers/get/parameters").findValuesAsText("in").contains("cookie"), "cookie parameter");
        assertTrue(spec.at("/info/description").asText().contains("```mermaid"), "mermaid in the description");
        assertFalse(spec.at("/components/schemas/Product/properties/id/readOnly").isMissingNode(), "readOnly field");
        assertFalse(spec.at("/components/schemas/Product/properties/category/enum").isMissingNode(), "enum");
        assertTrue(spec.at("/paths/~1api~1auth~1login/post/security").isArray() && spec.at("/paths/~1api~1auth~1login/post/security").isEmpty(), "login is documented as public");
    }
}
