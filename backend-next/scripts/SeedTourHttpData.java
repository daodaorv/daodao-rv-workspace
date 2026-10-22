import java.sql.*;
import java.time.LocalDate;

/** Seeds a minimal tourism product for the isolated HTTP closure only. */
public final class SeedTourHttpData {
    public static void main(String[] args) throws Exception {
        if (args.length < 4) throw new IllegalArgumentException("host port database user [password]");
        String url = "jdbc:mysql://" + args[0] + ":" + args[1] + "/" + args[2]
                + "?useUnicode=true&characterEncoding=utf8&useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true";
        String password = args.length >= 5 ? args[4] : "";
        LocalDate date = LocalDate.now().plusDays(45);
        try (Connection c = DriverManager.getConnection(url, args[3], password)) {
            long productId;
            try (PreparedStatement p = c.prepareStatement(
                    "INSERT INTO service_product(product_code,product_type,name,city,description,base_price,status,operator_id) VALUES(?,?,?,?,?,?,?,1)", Statement.RETURN_GENERATED_KEYS)) {
                p.setString(1, "HTTP-TOUR-" + System.currentTimeMillis()); p.setString(2, "tour");
                p.setString(3, "HTTP隔离旅游线路"); p.setString(4, "TestCity"); p.setString(5, "HTTP隔离旅游产品");
                p.setBigDecimal(6, new java.math.BigDecimal("600.00")); p.setString(7, "active"); p.executeUpdate();
                try (ResultSet keys = p.getGeneratedKeys()) { keys.next(); productId = keys.getLong(1); }
            }
            try (PreparedStatement p = c.prepareStatement("INSERT INTO tour_product_detail(product_id,duration_days,meeting_location,max_travelers,itinerary,inclusions,exclusions,operator_id) VALUES(?,?,?,?,?,?,?,1)")) {
                p.setLong(1, productId); p.setInt(2, 3); p.setString(3, "TestCity集合"); p.setInt(4, 20);
                p.setString(5, "隔离测试行程"); p.setString(6, "基础服务"); p.setString(7, "自费项目"); p.executeUpdate();
            }
            try (PreparedStatement p = c.prepareStatement("INSERT INTO service_product_price(product_id,version_no,start_date,end_date,price,status,operator_id) VALUES(?,?,?,?,?,'active',1)")) {
                p.setLong(1, productId); p.setInt(2, 1); p.setDate(3, Date.valueOf(date.minusDays(1))); p.setDate(4, Date.valueOf(date.plusDays(30))); p.setBigDecimal(5, new java.math.BigDecimal("600.00")); p.executeUpdate();
            }
            try (PreparedStatement p = c.prepareStatement("INSERT INTO service_product_availability(product_id,available_date,capacity,reserved,status,operator_id) VALUES(?,?,20,0,'open',1)")) {
                p.setLong(1, productId); p.setDate(2, Date.valueOf(date)); p.executeUpdate();
            }
            System.out.println("TOUR_HTTP_FIXTURE_PASS productId=" + productId + " serviceDate=" + date + " amount=1200.00");
        }
    }
}
