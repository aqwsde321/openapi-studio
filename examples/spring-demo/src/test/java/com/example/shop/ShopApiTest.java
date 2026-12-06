package com.example.shop;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class ShopApiTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;

    String token() throws Exception {
        var body = mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"demo\",\"password\":\"demo1234\"}"))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return "Bearer " + json.readTree(body).get("accessToken").asText();
    }

    @Test void loginRejectsWrongPasswordAndProtectedApisNeedAToken() throws Exception {
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content("{\"username\":\"demo\",\"password\":\"x\"}"))
            .andExpect(status().isUnauthorized());
        mvc.perform(get("/api/products")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/system/health")).andExpect(status().isOk());
        mvc.perform(get("/api/auth/me").header("Authorization", token())).andExpect(jsonPath("$.username").value("demo"));
    }

    @Test void productListFiltersSortsAndPages() throws Exception {
        mvc.perform(get("/api/products").header("Authorization", token()).param("category", "BOOK").param("sort", "PRICE_ASC").param("size", "2"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items.length()").value(2))
            .andExpect(jsonPath("$.size").value(2))
            .andExpect(jsonPath("$.totalItems").isNumber())
            .andExpect(jsonPath("$.items[0].category").value("BOOK"));
        mvc.perform(get("/api/products").header("Authorization", token()).param("q", "no-such-product-xyz"))
            .andExpect(jsonPath("$.items.length()").value(0));
    }

    @Test void productCreateValidatesAndSetsLocation() throws Exception {
        mvc.perform(post("/api/products").header("Authorization", token()).contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"\",\"price\":-1}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.errors.length()").value(org.hamcrest.Matchers.greaterThanOrEqualTo(2)));
        var created = mvc.perform(post("/api/products").header("Authorization", token()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"테스트 상품\",\"price\":1000,\"category\":\"FOOD\",\"stock\":5}"))
            .andExpect(status().isCreated()).andExpect(header().exists("Location")).andReturn().getResponse().getContentAsString();
        String id = json.readTree(created).get("id").asText();
        mvc.perform(patch("/api/products/" + id + "/stock").header("Authorization", token()).contentType(MediaType.APPLICATION_JSON).content("{\"delta\":-5}"))
            .andExpect(jsonPath("$.stock").value(0));
        mvc.perform(patch("/api/products/" + id + "/stock").header("Authorization", token()).contentType(MediaType.APPLICATION_JSON).content("{\"delta\":-1}"))
            .andExpect(status().isConflict());
        mvc.perform(delete("/api/products/" + id).header("Authorization", token())).andExpect(status().isNoContent());
        mvc.perform(get("/api/products/" + id).header("Authorization", token())).andExpect(status().isNotFound());
    }

    @Test void orderTotalsCancelAndStatusFlow() throws Exception {
        String auth = token();
        String order = "{\"customerId\":\"c-1\",\"items\":[{\"productId\":\"p-1\",\"quantity\":2}],"
            + "\"payment\":{\"type\":\"CARD\",\"cardNumber\":\"4111111111111111\",\"installments\":3}}";
        var created = mvc.perform(post("/api/orders").header("Authorization", auth).contentType(MediaType.APPLICATION_JSON).content(order))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.status").value("PAID")).andExpect(jsonPath("$.payment.type").value("CARD"))
            .andReturn().getResponse().getContentAsString();
        JsonNode node = json.readTree(created);
        org.junit.jupiter.api.Assertions.assertTrue(node.get("totalAmount").asLong() > 0);
        String id = node.get("id").asText();
        mvc.perform(post("/api/orders/" + id + "/cancel").header("Authorization", auth)).andExpect(jsonPath("$.status").value("CANCELLED"));
        mvc.perform(post("/api/orders/" + id + "/cancel").header("Authorization", auth)).andExpect(status().isConflict());
        mvc.perform(post("/api/orders").header("Authorization", auth).contentType(MediaType.APPLICATION_JSON)
                .content("{\"customerId\":\"c-1\",\"items\":[{\"productId\":\"p-1\",\"quantity\":1}],\"payment\":{\"type\":\"BANK_TRANSFER\",\"bank\":\"국민\",\"accountHolder\":\"홍길동\"}}"))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.status").value("PENDING"));
    }

    @Test void filesUploadListAndDownload() throws Exception {
        String auth = token();
        var file = new MockMultipartFile("file", "memo.txt", "text/plain", "안녕".getBytes());
        var created = mvc.perform(multipart("/api/files").file(file).param("description", "메모").header("Authorization", auth))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.filename").value("memo.txt")).andReturn().getResponse().getContentAsString();
        String id = json.readTree(created).get("id").asText();
        mvc.perform(get("/api/files/" + id + "/download").header("Authorization", auth)).andExpect(status().isOk()).andExpect(content().bytes("안녕".getBytes()));
        mvc.perform(multipart("/api/files").header("Authorization", auth)).andExpect(status().isBadRequest());
    }

    @Test void jobsReportProgressAndCanBeCancelled() throws Exception {
        String auth = token();
        var created = mvc.perform(post("/api/jobs/reports").header("Authorization", auth).contentType(MediaType.APPLICATION_JSON).content("{\"durationSeconds\":30,\"format\":\"PDF\"}"))
            .andExpect(status().isAccepted()).andReturn().getResponse().getContentAsString();
        String id = json.readTree(created).get("id").asText();
        mvc.perform(get("/api/jobs/" + id).header("Authorization", auth)).andExpect(jsonPath("$.status").value("RUNNING")).andExpect(jsonPath("$.progress").isNumber());
        mvc.perform(delete("/api/jobs/" + id).header("Authorization", auth)).andExpect(status().isNoContent());
        mvc.perform(get("/api/jobs/" + id).header("Authorization", auth)).andExpect(jsonPath("$.status").value("CANCELLED"));
        mvc.perform(post("/api/jobs/reports").header("Authorization", auth).contentType(MediaType.APPLICATION_JSON).content("{\"durationSeconds\":999,\"format\":\"PDF\"}"))
            .andExpect(status().isBadRequest());
    }

    @Test void systemEndpointsCoverHeadersCookiesSlowAndForcedStatus() throws Exception {
        String auth = token();
        mvc.perform(get("/api/system/headers").header("Authorization", auth).header("X-Trace-Id", "t-1").cookie(new jakarta.servlet.http.Cookie("theme", "dark")))
            .andExpect(jsonPath("$.traceId").value("t-1")).andExpect(jsonPath("$.theme").value("dark"));
        mvc.perform(get("/api/system/status/418").header("Authorization", auth)).andExpect(status().is(418));
        long start = System.currentTimeMillis();
        mvc.perform(get("/api/system/slow").header("Authorization", auth).param("seconds", "1")).andExpect(status().isOk());
        org.junit.jupiter.api.Assertions.assertTrue(System.currentTimeMillis() - start >= 900);
        mvc.perform(post("/api/system/echo").header("Authorization", auth).contentType(MediaType.APPLICATION_JSON).content("{\"a\":[1,2]}"))
            .andExpect(jsonPath("$.body.a[1]").value(2));
    }
}
